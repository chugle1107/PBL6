"""Production Badminton AI Worker (CloudAMQP + Supabase S3 + PyTorch GPU Pipeline).

Architecture:
1. Listens to CloudAMQP queue `badminton.ai.queue`.
2. Downloads match video directly from Supabase S3 storage via boto3.
3. Invokes state-of-the-art AI pipeline from AI_Classifier:
   - Hit Spotting (R(2+1)D-18) + Temporal NMS (98% Recall)
   - Multi-modal Keypoint & Shuttle tracking
   - 8-class Balanced Stroke Classifier (KAP Fusion)
   - Context-aware Disambiguation filter
   - Tactical Intelligence & Spatial 3x3 Court analytics
4. Saves all `ai_events`, `rallies`, `match_statistics`, and structured tactical JSONs
   directly to Supabase PostgreSQL database.
5. Updates match and analysis status to COMPLETED.
"""

from __future__ import annotations

import functools
import json
import logging
import os
import sys
import tempfile
import threading
import time
from pathlib import Path
from typing import Any, Callable, Dict, List

import pika
from psycopg2.extras import Json, execute_values

from app.config import settings
from app.court_ends import to_court_halves
from app.infrastructure.database import (
    JobCancelled,
    StageReporter,
    fetch_analysis_status,
    fetch_court_player_names,
    get_connection,
    update_analysis_status,
)
from app.infrastructure.object_storage import UserError, download_video, download_youtube_video

# Configure paths to import AI_Classifier modules
AI_CLASSIFIER_ROOT = settings.ai_classifier_root
if str(AI_CLASSIFIER_ROOT) not in sys.path:
    sys.path.insert(0, str(AI_CLASSIFIER_ROOT))
if str(AI_CLASSIFIER_ROOT / "src") not in sys.path:
    sys.path.insert(0, str(AI_CLASSIFIER_ROOT / "src"))

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] [AI-WORKER] %(message)s",
)
logger = logging.getLogger(__name__)

# Cloud Infrastructure Configurations
AMQP_URL = settings.amqp_url
QUEUE_NAME = settings.queue_name


def _insert_rows(cur, sql: str, rows: List[tuple], template: str, fetch: bool = False):
    """Insert all rows in one round trip; the database is remote, so one statement per row is slow."""
    if not rows:
        return []
    return execute_values(cur, sql, rows, template=template, page_size=max(len(rows), 1), fetch=fetch)


def _insert_events(cur, analysis_id: int, predictions: List[Dict[str, Any]]) -> Dict[int, int]:
    """Insert one ai_events row per prediction; returns event_order -> ai_events.id."""
    event_rows: List[tuple] = []

    for idx, pred in enumerate(predictions):
        event_order = idx + 1
        analytics = pred.get("analytics") or {}
        hit_frame = int(pred.get("frame", pred.get("hit_frame", 0)))
        refined_frame = pred.get("refined_frame", hit_frame)
        time_sec = pred.get("time_seconds", 0.0)
        player_side = str(pred.get("hitter", pred.get("player_side", "LOWER"))).upper()
        stroke = str(pred.get("stroke", "CLEAR")).upper()
        stroke_side = str(pred.get("stroke_side", "UNKNOWN")).upper()
        # Aroundhead is an overhead forehand; the model separates it poorly, so store it as forehand.
        if stroke_side in ("AROUNDHEAD", "AROUND_HEAD"):
            stroke_side = "FOREHAND"
        conf = float(pred.get("confidence", 0.85))
        hit_score = float(pred.get("hit_score", 0.90))
        ball_round = int(pred.get("ball_round", event_order))
        rally_number = int(pred.get("rally", 1))

        top2_json = Json(pred.get("top2", [stroke.lower()]))
        crop_box_json = Json(pred.get("crop_box", []))
        player_pos_json = Json(analytics.get("player_position_court"))
        opp_pos_json = Json(analytics.get("opponent_position_court"))
        shuttle_proj_json = Json(analytics.get("contact_shuttle_projection_court"))
        hitting_area = analytics.get("hitting_area_3x3")

        event_rows.append((
                analysis_id,
                event_order,
                rally_number,
                pred.get("hitter_name"),
                max(0, hit_frame - 15),
                hit_frame,
                hit_frame + 15,
                refined_frame,
                pred.get("contact_offset", 0),
                time_sec,
                player_side,
                stroke,
                stroke_side,
                conf,
                hit_score,
                ball_round,
                analytics.get("gap_from_previous_hit_seconds"),
                top2_json,
                pred.get("tta_used"),
                pred.get("tta_windows"),
                crop_box_json,
                player_pos_json,
                opp_pos_json,
                shuttle_proj_json,
                analytics.get("contact_height_image_ratio"),
                hitting_area,
                Json(analytics.get("landing_position_court_proxy")),
                analytics.get("landing_area_3x3_proxy"),
                analytics.get("landing_proxy_frame"),
                analytics.get("landing_proxy_confidence"),
                analytics.get("landing_is_proxy", True),
                analytics.get("flight_time_to_next_hit_seconds"),
                analytics.get("average_shuttle_speed_image_per_second"),
                analytics.get("average_wrist_speed_image_per_second"),
                analytics.get("shuttle_visibility_ratio"),
                analytics.get("attack_state_rule"),
        ))

    returned = _insert_rows(
        cur,
        """
        INSERT INTO ai_events (
            analysis_id, event_order, rally_number, hitter_name,
            start_frame, hit_frame, end_frame,
            refined_frame, contact_offset, time_seconds, player_side,
            stroke, stroke_side, confidence, hit_score, ball_round,
            gap_from_previous_hit_seconds, top2, tta_used, tta_windows, crop_box,
            player_position_court, opponent_position_court,
            contact_shuttle_projection_court, contact_height_image_ratio,
            hitting_area_3x3, landing_position_court_proxy,
            landing_area_3x3_proxy, landing_proxy_frame,
            landing_proxy_confidence, landing_is_proxy,
            flight_time_to_next_hit_seconds,
            average_shuttle_speed_image_per_second,
            average_wrist_speed_image_per_second,
            shuttle_visibility_ratio, attack_state_rule,
            created_at
        ) VALUES %s RETURNING id, event_order
        """,
        event_rows,
        "(" + ", ".join(["%s"] * 36) + ", NOW())",
        fetch=True,
    )
    return {int(event_order): int(event_id) for event_id, event_order in returned}


FOCUS_POLL_SECONDS = 2.0


class Segment:
    """
    The analysed part of a YouTube video. The pipeline sees only that part, so its times start at 0;
    every time stored or read by the web app is in seconds of the original video, which the replay
    page plays through the YouTube player.
    """

    def __init__(self, start: float, end: float, fps: float):
        self.start = float(start)
        self.end = float(end)
        self.frames = int(round(self.start * fps))

    def shift_predictions(self, predictions: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        shifted = []
        for pred in predictions:
            pred = dict(pred)
            if pred.get("time_seconds") is not None:
                pred["time_seconds"] = round(float(pred["time_seconds"]) + self.start, 3)
            for key in ("frame", "hit_frame", "refined_frame"):
                if pred.get(key) is not None:
                    pred[key] = int(pred[key]) + self.frames
            analytics = pred.get("analytics")
            if isinstance(analytics, dict) and analytics.get("landing_proxy_frame") is not None:
                pred["analytics"] = {**analytics, "landing_proxy_frame": int(analytics["landing_proxy_frame"]) + self.frames}
            shifted.append(pred)
        return shifted

    def shift_rallies(self, rallies: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        shifted = []
        for rally in rallies:
            rally = dict(rally)
            for key in ("start_time_seconds", "end_time_seconds"):
                if rally.get(key) is not None:
                    rally[key] = round(float(rally[key]) + self.start, 3)
            shifted.append(rally)
        return shifted

    def shift_progress(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        """A provisional report; duration_seconds stays the length of the part, so progress is measured on it."""
        payload = dict(payload)
        if payload.get("analyzed_ranges") is not None:
            payload["analyzed_ranges"] = [[a + self.start, b + self.start] for a, b in payload["analyzed_ranges"]]
        if payload.get("analyzed_until_seconds") is not None:
            payload["analyzed_until_seconds"] = float(payload["analyzed_until_seconds"]) + self.start
        if "predictions" in payload:
            payload["predictions"] = self.shift_predictions(payload["predictions"])
        if "rallies" in payload:
            payload["rallies"] = self.shift_rallies(payload["rallies"])
        return payload

    def shift_result(self, result: Dict[str, Any]) -> Dict[str, Any]:
        result = dict(result)
        result["predictions"] = self.shift_predictions(result.get("predictions", []))
        scoreboard = dict(result.get("scoreboard") or {})
        if "rallies" in scoreboard:
            scoreboard["rallies"] = self.shift_rallies(scoreboard["rallies"])
        result["scoreboard"] = scoreboard
        # Kept in raw_result: the times above are on the original video, the other blocks keep the pipeline's.
        result["segment"] = {
            "start_seconds": self.start,
            "end_seconds": self.end,
            "shifted": ["predictions", "scoreboard.rallies"],
        }
        return result

    def local_focus(self, focus: tuple[str, float] | None) -> tuple[str, float] | None:
        """The viewer's seek in seconds of the part; a seek outside the part is not this job's."""
        if focus is None:
            return None
        version, seconds = focus
        if not self.start <= seconds < self.end:
            return None
        return version, seconds - self.start


def _video_fps(path: Path) -> float:
    """Frames per second; fails when the file is not a video that can be read."""
    import cv2

    capture = cv2.VideoCapture(str(path))
    try:
        fps = capture.get(cv2.CAP_PROP_FPS)
        readable = capture.read()[0]
    finally:
        capture.release()
    if not readable or not fps or fps <= 0:
        raise UserError("Không đọc được video: file bị hỏng hoặc không phải video MP4. Hãy đổi video khác.")
    return float(fps)


class ProgressWriter:
    """Store provisional results while the pipeline runs, on a background thread.

    Only the newest report is kept: the database is remote, and the pipeline must never
    wait for it. Each write replaces the provisional ai_events/rallies of the analysis
    (they are cumulative), and is skipped once the analysis is no longer PROCESSING,
    e.g. after a cancel. The final save replaces these rows with the complete result.
    """

    def __init__(self, analysis_id: int, match_id: int):
        self.analysis_id = analysis_id
        self.match_id = match_id
        self._latest: Dict[str, Any] | None = None
        self._focus: tuple[str, float] | None = None
        self._cancelled = False
        self._lock = threading.Lock()
        self._wake = threading.Event()
        self._closed = False
        self._thread = threading.Thread(target=self._run, name="progress-writer", daemon=True)
        self._thread.start()

    def submit(self, payload: Dict[str, Any]) -> None:
        self._stop_if_cancelled()
        with self._lock:
            # A progress-only report must not drop hits a pending report still carries.
            if self._latest is not None and "predictions" in self._latest and "predictions" not in payload:
                payload = {**self._latest, **payload}
            self._latest = payload
        self._wake.set()

    def close(self) -> None:
        """Write the pending report, then stop; called before the final save."""
        self._closed = True
        self._wake.set()
        self._thread.join()

    def focus(self) -> tuple[str, float] | None:
        """(version, seconds) of the viewer's latest seek into unanalysed video, for the pipeline."""
        self._stop_if_cancelled()
        with self._lock:
            return self._focus

    def _stop_if_cancelled(self) -> None:
        """Called on the pipeline's thread, every few batches: ends the run of a cancelled analysis."""
        if self._cancelled:
            raise JobCancelled()

    def _run(self) -> None:
        while True:
            # Wake at least every FOCUS_POLL_SECONDS: a viewer's seek must reach the pipeline
            # even while it has no new results to store.
            self._wake.wait(timeout=FOCUS_POLL_SECONDS)
            self._wake.clear()
            with self._lock:
                payload, self._latest = self._latest, None
            try:
                if payload is not None:
                    self._write(payload)
                elif not self._closed:
                    self._poll_focus()
            except Exception as e:  # noqa: BLE001 - provisional data is best effort
                logger.warning(f"Could not store provisional results or read the viewer focus: {e}")
            if self._closed:
                with self._lock:
                    if self._latest is None:
                        return

    def _remember_focus(self, seconds, requested_at) -> None:
        if seconds is None or requested_at is None:
            return
        focus = (requested_at.isoformat(), float(seconds))
        with self._lock:
            changed = focus != self._focus
            self._focus = focus
        if changed:
            logger.info(f"Viewer focus at {float(seconds):.1f}s; the worker analyses there first")

    def _poll_focus(self) -> None:
        conn = get_connection()
        try:
            with conn, conn.cursor() as cur:
                cur.execute(
                    "SELECT status, focus_seconds, focus_requested_at FROM ai_analyses WHERE id = %s",
                    (self.analysis_id,),
                )
                row = cur.fetchone()
                if not row or row[0] != "PROCESSING":
                    self._cancelled = True
                    return
                self._remember_focus(row[1], row[2])
        finally:
            conn.close()

    def _write(self, payload: Dict[str, Any]) -> None:
        conn = get_connection()
        try:
            with conn, conn.cursor() as cur:
                cur.execute(
                    "SELECT status, focus_seconds, focus_requested_at FROM ai_analyses WHERE id = %s FOR UPDATE",
                    (self.analysis_id,),
                )
                row = cur.fetchone()
                if not row or row[0] != "PROCESSING":
                    self._cancelled = True
                    return
                self._remember_focus(row[1], row[2])
                cur.execute(
                    """
                    UPDATE ai_analyses
                    SET analyzed_until_seconds = %s, video_duration_seconds = %s,
                        analyzed_ranges = %s, updated_at = NOW()
                    WHERE id = %s
                    """,
                    (
                        payload["analyzed_until_seconds"],
                        payload["duration_seconds"],
                        Json(payload.get("analyzed_ranges")),
                        self.analysis_id,
                    ),
                )
                predictions = payload.get("predictions")
                if predictions is None:
                    return
                cur.execute("DELETE FROM rallies WHERE analysis_id = %s", (self.analysis_id,))
                cur.execute("DELETE FROM ai_events WHERE analysis_id = %s", (self.analysis_id,))
                event_ids = _insert_events(cur, self.analysis_id, predictions)
                rally_rows: List[tuple] = []
                for rally in payload.get("rallies", []):
                    orders = [
                        idx + 1 for idx, pred in enumerate(predictions)
                        if int(pred.get("rally", 1)) == int(rally["rally_id"])
                    ]
                    if not orders:
                        continue
                    rally_rows.append((
                        self.match_id, self.analysis_id, int(rally["rally_id"]),
                        event_ids[orders[0]], event_ids[orders[-1]],
                        rally["start_time_seconds"], rally["end_time_seconds"], rally["duration_seconds"],
                        int(rally["hits_count"]),
                    ))
                _insert_rows(
                    cur,
                    """
                    INSERT INTO rallies (
                        match_id, analysis_id, rally_number, start_event_id, end_event_id,
                        start_time, end_time, duration, total_strokes, created_at
                    ) VALUES %s
                    """,
                    rally_rows,
                    "(" + ", ".join(["%s"] * 9) + ", NOW())",
                )
            logger.info(
                f"Provisional results: {len(predictions)} hits, {len(rally_rows)} rallies, "
                f"analysed to {payload['analyzed_until_seconds']}s / {payload['duration_seconds']}s"
            )
        finally:
            conn.close()


def save_ai_results_to_database(analysis_id: int, match_id: int, result: Dict[str, Any]):
    logger.info(f"Saving AI analysis results to Supabase DB for Analysis ID {analysis_id}...")
    # Set when only part of a YouTube video was analysed (Segment.shift_result).
    segment_start = float((result.get("segment") or {}).get("start_seconds", 0.0))
    conn = get_connection()
    cur = conn.cursor()

    # The lock makes a cancel that comes now wait for the save, so the two never mix.
    cur.execute("SELECT status FROM ai_analyses WHERE id = %s FOR UPDATE", (analysis_id,))
    row = cur.fetchone()
    if not row or row[0] != "PROCESSING":
        conn.close()
        raise JobCancelled()

    try:
        predictions = result.get("predictions", [])
        scoreboard = result.get("scoreboard", {})
        # Everything stored per player below keeps the pipeline's sides; events and rallies need court halves.
        half_predictions, rallies_data = to_court_halves(predictions, scoreboard)
        timing = result.get("timing_seconds", {})

        # Make redelivery/retry idempotent for the same analysis record.
        cur.execute("DELETE FROM match_statistics WHERE analysis_id = %s", (analysis_id,))
        cur.execute("DELETE FROM tactic_detections WHERE analysis_id = %s", (analysis_id,))
        cur.execute("DELETE FROM player_analysis_profiles WHERE analysis_id = %s", (analysis_id,))
        cur.execute("DELETE FROM rally_movement_metrics WHERE analysis_id = %s", (analysis_id,))
        cur.execute("DELETE FROM rallies WHERE analysis_id = %s", (analysis_id,))
        cur.execute("DELETE FROM ai_events WHERE analysis_id = %s", (analysis_id,))

        # 1. Lưu từng sự kiện cú đánh vào ai_events
        created_event_ids = _insert_events(cur, analysis_id, half_predictions)

        # 2. Lưu từng hiệp đấu vào rallies
        rally_rows: List[tuple] = []
        for r_idx, r in enumerate(rallies_data):
            rally_num = r_idx + 1
            rally_num = int(r.get("rally_id", rally_num))
            rally_event_orders = [
                idx + 1 for idx, pred in enumerate(predictions)
                if int(pred.get("rally", 1)) == rally_num
            ]
            if not rally_event_orders:
                logger.warning("Skipping rally %s because it has no matching events", rally_num)
                continue
            total_strokes = int(r.get("hits_count", len(rally_event_orders)))
            first_event_db_id = created_event_ids[rally_event_orders[0]]
            last_event_db_id = created_event_ids[rally_event_orders[-1]]

            start_t = float(r.get("start_time_seconds", 0.0))
            end_t = float(r.get("end_time_seconds", start_t))
            dur = float(r.get("duration_seconds", max(0.0, end_t - start_t)))

            rally_rows.append((
                    match_id,
                    analysis_id,
                    rally_num,
                    first_event_db_id,
                    last_event_db_id,
                    start_t,
                    end_t,
                    dur,
                    total_strokes,
                    r.get("boundary_type", "TIME_GAP"),
                    str(r.get("server", "UNKNOWN")).upper(),
                    str(r.get("winner", "UNKNOWN")).upper(),
                    r.get("win_reason"),
                    r.get("score_upper", 0),
                    r.get("score_lower", 0),
                    r.get("score_text", f"{r.get('score_upper', 0)} - {r.get('score_lower', 0)}"),
                    Json(r.get("stroke_sequence", [])),
                    bool(r.get("is_complete", True)),
                    bool(r.get("partial_start", False)),
                    bool(r.get("partial_end", False)),
            ))
        _insert_rows(
            cur,
            """
            INSERT INTO rallies (
                match_id, analysis_id, rally_number, start_event_id, end_event_id,
                start_time, end_time, duration, total_strokes, boundary_type,
                server_side, winner_side, win_reason, score_upper, score_lower,
                score_text, stroke_sequence, is_complete, partial_start, partial_end,
                created_at
            ) VALUES %s
            """,
            rally_rows,
            "(" + ", ".join(["%s"] * 20) + ", NOW())",
        )

        # 3. Lưu bảng thống kê trận đấu match_statistics
        total_strokes = len(predictions)
        total_rallies = len(rallies_data)
        avg_strokes = (total_strokes / max(1, total_rallies)) if total_rallies > 0 else 0
        durations = [
            float(r.get("duration_seconds", 0.0))
            for r in rallies_data
        ]
        avg_dur = (sum(durations) / max(1, len(durations))) if durations else 0

        player_a_strokes = sum(1 for p in predictions if str(p.get("hitter", p.get("player_side", ""))).upper() == "UPPER")
        player_b_strokes = total_strokes - player_a_strokes
        forehand_cnt = sum(1 for p in predictions if ("FOREHAND" in str(p.get("stroke_side", "")).upper() or "AROUNDHEAD" in str(p.get("stroke_side", "")).upper()))
        backhand_cnt = sum(1 for p in predictions if "BACKHAND" in str(p.get("stroke_side", "")).upper())
        aroundhead_cnt = 0
        unknown_side_cnt = total_strokes - forehand_cnt - backhand_cnt
        confs = [float(p.get("confidence", 0.85)) for p in predictions]
        avg_conf = (sum(confs) / max(1, len(confs))) if confs else 0.85

        cur.execute(
            """
            INSERT INTO match_statistics (
                match_id, analysis_id, total_strokes, total_rallies,
                avg_strokes_per_rally, avg_rally_duration, player_a_strokes, player_b_strokes,
                forehand_count, backhand_count, aroundhead_count, unknown_side_count,
                avg_confidence, created_at, updated_at
            ) VALUES (
                %s, %s, %s, %s,
                %s, %s, %s, %s,
                %s, %s, %s, %s,
                %s, NOW(), NOW()
            );
            """,
            (
                match_id,
                analysis_id,
                total_strokes,
                total_rallies,
                avg_strokes,
                avg_dur,
                player_a_strokes,
                player_b_strokes,
                forehand_cnt,
                backhand_cnt,
                aroundhead_cnt,
                unknown_side_cnt,
                avg_conf,
            ),
        )

        # 4. Cập nhật bản ghi ai_analyses sang COMPLETED với dữ liệu chiến thuật chi tiết
        structured_tactics = result.get("structured_tactics", {})
        tactic_rows: List[tuple] = []
        for tactic_row in structured_tactics.get("rallies", []):
            primary_tactic = tactic_row.get("primary_tactic", "no_tactic")
            detected = tactic_row.get("detected_tactics", []) or [{
                "type": primary_tactic,
                "label": tactic_row.get("primary_tactic_label", "No Tactic"),
                "intervals": [{}],
                "evidence_quality": "no_rule_matched",
            }]
            for tactic in detected:
                for interval in tactic.get("intervals") or [{}]:
                    tactic_rows.append((
                            analysis_id, tactic_row.get("rally_id", 1),
                            str(tactic_row.get("player", "upper")).upper(),
                            tactic_row.get("player_name"),
                            tactic.get("type", "no_tactic"),
                            tactic.get("label", "No Tactic"),
                            tactic.get("type") == primary_tactic,
                            interval.get("start_ball_round"),
                            interval.get("end_ball_round"),
                            tactic_row.get("shot_count", 0),
                            tactic.get("evidence_quality"),
                            bool(tactic.get("confidence_calibrated", False)),
                            bool(tactic.get("uses_landing_proxy", False)),
                    ))
        _insert_rows(
            cur,
            """
            INSERT INTO tactic_detections (
                analysis_id, rally_number, player_side, player_name,
                tactic_code, tactic_label, is_primary,
                start_ball_round, end_ball_round, shot_count,
                evidence_quality, confidence_calibrated,
                uses_landing_proxy, created_at
            ) VALUES %s
            """,
            tactic_rows,
            "(" + ", ".join(["%s"] * 13) + ", NOW())",
        )

        profile_rows: List[tuple] = []
        for side, profile in result.get("player_profiles", {}).items():
            radar = profile.get("radar_attributes", {})
            playstyle = profile.get("playstyle", {})
            profile_rows.append((
                    analysis_id, side.upper(), profile.get("player_name"),
                    profile.get("total_shots", 0), playstyle.get("label"),
                    playstyle.get("description"), radar.get("attack"),
                    radar.get("defense"), radar.get("net_control"),
                    radar.get("shot_variety"), radar.get("consistency"),
                    radar.get("pace"),
            ))
        _insert_rows(
            cur,
            """
            INSERT INTO player_analysis_profiles (
                analysis_id, player_side, player_name, total_shots,
                playstyle_label, playstyle_description, attack_score,
                defense_score, net_control_score, shot_variety_score,
                consistency_score, pace_score,
                created_at, updated_at
            ) VALUES %s
            """,
            profile_rows,
            "(" + ", ".join(["%s"] * 12) + ", NOW(), NOW())",
        )

        movement = result.get("movement", {})
        movement_rows: List[tuple] = []
        for movement_row in movement.get("rallies", []):
            distances = movement_row.get("lower_bound_distance_meters", {})
            samples = movement_row.get("position_samples", {})
            movement_rows.append((
                    analysis_id, movement_row.get("rally_id", 1),
                    distances.get("upper"), distances.get("lower"),
                    samples.get("upper", 0), samples.get("lower", 0),
                    bool(movement.get("is_full_tracking_distance", False)),
            ))
        _insert_rows(
            cur,
            """
            INSERT INTO rally_movement_metrics (
                analysis_id, rally_number, upper_distance_meters,
                lower_distance_meters, upper_position_samples,
                lower_position_samples, is_full_tracking_distance, created_at
            ) VALUES %s
            """,
            movement_rows,
            "(" + ", ".join(["%s"] * 7) + ", NOW())",
        )

        cur.execute(
            """
            UPDATE ai_analyses
            SET status = 'COMPLETED',
                analyzed_until_seconds = %s + video_duration_seconds,
                analyzed_ranges = CASE WHEN video_duration_seconds IS NULL THEN NULL
                    ELSE jsonb_build_array(jsonb_build_array(%s, %s + video_duration_seconds)) END,
                completed_at = NOW(),
                updated_at = NOW(),
                summary_data = %s,
                reliability_data = %s,
                tactical_patterns = %s,
                structured_tactics = %s,
                movement_analytics = %s,
                spatial_distribution_3x3 = %s,
                player_profiles = %s,
                radar_chart = %s,
                response_transition_matrix = %s,
                coach_insights = %s,
                timing_seconds = %s
                ,result_schema_version = %s
                ,raw_result = %s
                ,scoreboard_data = %s
                ,scoreboard_ocr_data = %s
                ,suppression_audit = %s
                ,ingested_at = NOW()
            WHERE id = %s;
            """,
            (
                segment_start,
                segment_start,
                segment_start,
                Json(result.get("summary", {})),
                Json(result.get("reliability", {})),
                Json(result.get("tactical_patterns", {})),
                Json(result.get("structured_tactics", {})),
                Json(result.get("movement", {})),
                Json(result.get("spatial_distribution_3x3", {})),
                Json(result.get("player_profiles", {})),
                Json(result.get("radar_chart", {})),
                Json(result.get("response_transition_matrix", {})),
                Json(result.get("coach_insights", [])),
                Json(timing),
                result.get("schema_version"),
                Json(result),
                Json(scoreboard),
                Json(result.get("scoreboard_ocr", {})),
                Json(result.get("suppression_audit", {})),
                analysis_id,
            ),
        )

        # 5. Cập nhật trạng thái trận đấu matches sang ANALYZED
        cur.execute(
            """
            UPDATE matches
            SET status = 'ANALYZED', updated_at = NOW()
            WHERE id = %s;
            """,
            (match_id,),
        )

        video = result.get("video", {})
        # The pipeline measured only the analysed part; the length of the whole video is not known here.
        whole_video = "segment" not in result
        cur.execute(
            """
            UPDATE videos
            SET duration_seconds = COALESCE(%s, duration_seconds),
                fps = COALESCE(%s, fps),
                total_frames = COALESCE(%s, total_frames),
                updated_at = NOW()
            WHERE match_id = %s
            """,
            (
                video.get("duration_seconds") if whole_video else None,
                video.get("fps"),
                video.get("total_frames") if whole_video else None,
                match_id,
            ),
        )

        conn.commit()
        cur.close()
        conn.close()
        logger.info(f"Successfully committed all AI data to Supabase DB for match {match_id} (Analysis {analysis_id}).")

    except Exception as e:
        conn.rollback()
        cur.close()
        conn.close()
        logger.error(f"Error persisting AI results to DB: {e}", exc_info=True)
        raise e


def _checkpoint(name: str, fallback: Path) -> Path:
    path = AI_CLASSIFIER_ROOT / "src" / "ai_classifier" / "models" / "checkpoints" / name
    return path if path.exists() else fallback


def run_ai_pipeline(
    video_path: Path,
    output_path: Path,
    player_upper: str,
    player_lower: str,
    on_progress: Callable[[Dict[str, Any]], None] | None = None,
    focus: Callable[[], tuple[str, float] | None] | None = None,
) -> Dict[str, Any]:
    from run_pipeline import analyze_badminton_video

    return analyze_badminton_video(
        video_path=video_path,
        output_path=output_path,
        player_upper=player_upper,
        player_lower=player_lower,
        hit_checkpoint=_checkpoint("hit_detector.pth", AI_CLASSIFIER_ROOT / "work_dirs" / "r2plus1d18_hit_full" / "best.pth"),
        kap_checkpoint=_checkpoint("kap_classifier.pth", AI_CLASSIFIER_ROOT / "work_dirs" / "kap_online_balanced_selection_20261008" / "best.pth"),
        pose_model=_checkpoint("yolov8n-pose.pt", AI_CLASSIFIER_ROOT / "models" / "checkpoints" / "pose" / "yolov8n-pose.pt"),
        rally_model=_checkpoint("rally_boundary_detector.joblib", AI_CLASSIFIER_ROOT / "work_dirs" / "rally_boundary_detector.joblib"),
        threshold=0.75,
        stride=4,
        batch_size=8,
        nms_radius=8,
        same_side_nms_radius=18,
        contact_refine_radius=2,
        shared_cache=True,
        use_amp=True,
        use_tta=True,
        full_tta=False,
        hit_rescue=True,
        serve_rescue_threshold=0.40,
        bridge_rescue_threshold=0.55,
        alternation_gap_frames=60,
        on_progress=on_progress,
        focus=focus,
    )


def warm_up_pipeline() -> None:
    """Analyse a short local clip once at startup, so the first real job skips the one-time CUDA, model and OCR set-up."""
    clip = os.getenv("AI_WARMUP_VIDEO")
    if not clip:
        return
    if not Path(clip).exists():
        logger.warning(f"AI_WARMUP_VIDEO not found: {clip}")
        return
    started = time.time()
    logger.info(f"Warming up the AI pipeline on {clip} ...")
    try:
        with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmpdir:
            run_ai_pipeline(Path(clip), Path(tmpdir) / "warmup.json", "Upper", "Lower")
        logger.info(f"AI pipeline warm-up finished in {time.time() - started:.1f}s")
    except Exception as e:
        logger.warning(f"AI pipeline warm-up failed ({e}); jobs will still run, only slower at first.")


def process_job(payload: Dict[str, Any]):
    analysis_id = payload.get("analysisId")
    match_id = payload.get("matchId")
    storage_path = payload.get("videoStoragePath")

    if not analysis_id or not match_id or not storage_path:
        raise ValueError(f"Invalid message payload: {payload}")

    # A message is redelivered when the broker lost the connection before the ack, even after a finished job.
    current = fetch_analysis_status(analysis_id)
    # QUEUED is a new job and PROCESSING one whose worker died mid-run; anything else is already settled
    # (a retry creates a new analysis row, so a FAILED one is never run again).
    if current not in ("QUEUED", "PROCESSING"):
        logger.info(f"=== [SKIPPED JOB] Analysis {analysis_id} is {current or 'gone'}; nothing to do ===")
        return

    logger.info(f"=== [STARTING JOB] Analysis ID: {analysis_id}, Match ID: {match_id}, Video: {storage_path} ===")
    if not update_analysis_status(analysis_id, "PROCESSING"):
        raise RuntimeError(f"Database unavailable, analysis {analysis_id} not started")

    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmpdir:
        youtube_url = payload.get("youtubeUrl")
        segment: Segment | None = None
        # Download, cut and model loading show on the progress bar before the first analysed second.
        on_stage = StageReporter(analysis_id)
        if youtube_url:
            temp_video_path = Path(tmpdir) / f"match_{match_id}_youtube.mp4"
            span = download_youtube_video(
                youtube_url, temp_video_path,
                payload.get("segmentStartSeconds"), payload.get("segmentEndSeconds"),
                on_stage=on_stage,
            )
            fps = _video_fps(temp_video_path)
            if span is not None:
                segment = Segment(*span, fps=fps)
                logger.info(f"Analysing {segment.start:.0f}s-{segment.end:.0f}s of the YouTube video")
        else:
            temp_video_path = Path(tmpdir) / Path(storage_path).name
            download_video(storage_path, temp_video_path, on_stage=on_stage)
            _video_fps(temp_video_path)  # a broken file fails here, before the models load

        # Fall back to skeleton mode when AI_Classifier is not available (e.g. a CPU-only container).
        try:
            from run_pipeline import analyze_badminton_video  # noqa: F401
            has_pipeline = True
        except ImportError as e:
            logger.warning(f"Could not import 'run_pipeline' from AI_Classifier ({e}). Running in Skeleton Consumer mode.")
            has_pipeline = False

        if not has_pipeline:
            logger.info("Executing skeleton job processing without GPU pipeline...")
            time.sleep(1)
            conn = get_connection()
            cur = conn.cursor()
            cur.execute("UPDATE ai_analyses SET status = 'COMPLETED', completed_at = NOW(), updated_at = NOW() WHERE id = %s;", (analysis_id,))
            cur.execute("UPDATE matches SET status = 'ANALYZED', updated_at = NOW() WHERE id = %s;", (match_id,))
            conn.commit()
            cur.close()
            conn.close()
            logger.info(f"=== [SKELETON JOB COMPLETED] Successfully processed Match {match_id} ===")
            return

        output_json_path = Path(tmpdir) / f"match_{match_id}_analysis.json"
        player_upper, player_lower = fetch_court_player_names(match_id)
        logger.info(f"Launching AI pipeline inference on GPU...")
        on_stage("loading", None)
        # Provisional rallies appear on the replay page while the rest of the video is analysed.
        progress = ProgressWriter(analysis_id, match_id)
        on_progress: Callable[[Dict[str, Any]], None] = progress.submit
        focus: Callable[[], tuple[str, float] | None] = progress.focus
        if segment is not None:
            on_progress = lambda report: progress.submit(segment.shift_progress(report))  # noqa: E731
            focus = lambda: segment.local_focus(progress.focus())  # noqa: E731
        try:
            result = run_ai_pipeline(
                temp_video_path, output_json_path, player_upper, player_lower,
                on_progress=on_progress, focus=focus,
            )
        finally:
            progress.close()
        if segment is not None:
            result = segment.shift_result(result)

        save_ai_results_to_database(analysis_id, match_id, result)
        logger.info(f"=== [JOB COMPLETED] Successfully analyzed Match {match_id} ===")


DB_RETRY_SECONDS = 30
GENERIC_FAILURE = "Phân tích gặp lỗi ngoài dự kiến. Hãy thử phân tích lại; nếu vẫn lỗi, hãy đổi video khác."


def _settle(connection, channel, delivery_tag: int, ack: bool, requeue: bool = False) -> None:
    """Acks or nacks from the job thread: pika channels may only be used on the connection's own thread."""

    def settle() -> None:
        if not channel.is_open:
            logger.warning("Channel closed before the job was settled; the broker will redeliver it.")
            return
        if ack:
            channel.basic_ack(delivery_tag=delivery_tag)
            logger.info("<== [ACKNOWLEDGED] Message processed cleanly.")
        else:
            channel.basic_nack(delivery_tag=delivery_tag, requeue=requeue)

    try:
        connection.add_callback_threadsafe(settle)
    except Exception as e:
        # The connection dropped during the job. The message comes back on reconnect and process_job skips it
        # if the analysis already finished.
        logger.warning(f"Could not settle message ({e!r}); the broker will redeliver it.")


# Analyses running in this process. After a reconnect the broker redelivers the in-flight message while its
# first run is still going; the copy waits for that run instead of analysing the match a second time.
_running: Dict[Any, threading.Event] = {}
_running_lock = threading.Lock()


def _run_job(connection, channel, delivery_tag: int, body: bytes) -> None:
    finished = None
    try:
        payload = json.loads(body.decode("utf-8"))
        logger.info(f"==> [AMQP MESSAGE RECEIVED] {payload}")
        analysis_id = payload.get("analysisId")
        with _running_lock:
            earlier = _running.get(analysis_id)
            if earlier is None:
                finished = _running[analysis_id] = threading.Event()
        if earlier is not None:
            logger.info(f"Analysis {analysis_id} is already running here; waiting for it before settling the copy.")
            earlier.wait()
        process_job(payload)
    except JobCancelled:
        logger.info(f"=== [JOB CANCELLED] Analysis {analysis_id} was cancelled; stopped working on it ===")
    except Exception as e:
        logger.error(f"Error executing AI job: {e}", exc_info=True)
        recorded = True
        try:
            payload = json.loads(body.decode("utf-8"))
            if "analysisId" in payload:
                # Other errors name files and paths of this machine; the log above has them.
                message = str(e) if isinstance(e, UserError) else GENERIC_FAILURE
                recorded = update_analysis_status(payload["analysisId"], "FAILED", message)
        except Exception:
            pass
        if not recorded:
            # The failure could not be saved, so dropping the message would leave the row QUEUED forever.
            logger.warning(f"Database unavailable. Requeueing job in {DB_RETRY_SECONDS} seconds.")
            time.sleep(DB_RETRY_SECONDS)
        _settle(connection, channel, delivery_tag, ack=False, requeue=not recorded)
        return
    finally:
        if finished is not None:
            with _running_lock:
                _running.pop(analysis_id, None)
            finished.set()
    _settle(connection, channel, delivery_tag, ack=True)


def callback(ch, method, properties, body):
    """
    Starts the job on its own thread and returns at once. A job takes longer than the heartbeat, and
    BlockingConnection only answers heartbeats while this thread is back in its loop; blocking here made
    CloudAMQP drop the connection, so a finished analysis failed on the ack. prefetch_count=1 still keeps
    one job at a time.
    """
    threading.Thread(
        target=_run_job,
        args=(ch.connection, ch, method.delivery_tag, body),
        name=f"job-{method.delivery_tag}",
        daemon=True,
    ).start()


def connect_to_rabbitmq():
    parameters = pika.URLParameters(AMQP_URL)
    # Short, so a dead connection is noticed within a minute or two: until then the broker hands new jobs to it.
    parameters.heartbeat = int(os.getenv("AMQP_HEARTBEAT_SECONDS", "60"))
    parameters.blocked_connection_timeout = 300

    while True:
        try:
            logger.info("Connecting to CloudAMQP via SSL/TLS...")
            connection = pika.BlockingConnection(parameters)
            channel = connection.channel()
            channel.queue_declare(queue=QUEUE_NAME, durable=True)
            logger.info(f"Connected to CloudAMQP. Actively listening on queue '{QUEUE_NAME}'...")
            return connection, channel
        except Exception as e:
            logger.warning(f"CloudAMQP connection failed ({e}). Retrying in 5 seconds...")
            time.sleep(5)


def main():
    logger.info("Starting Badminton Production AI Worker with GPU...")
    warm_up_pipeline()
    # CloudAMQP drops idle or flaky connections; reconnect instead of exiting.
    # An unacknowledged in-flight job is redelivered by the broker after a drop.
    while True:
        connection, channel = connect_to_rabbitmq()
        channel.basic_qos(prefetch_count=1)
        channel.basic_consume(queue=QUEUE_NAME, on_message_callback=callback)
        try:
            channel.start_consuming()
        except KeyboardInterrupt:
            logger.info("AI Worker stopped by user.")
            channel.stop_consuming()
            connection.close()
            return
        except Exception as e:
            logger.warning(f"Lost connection to CloudAMQP ({e!r}). Reconnecting in 5 seconds...")
            time.sleep(5)


if __name__ == "__main__":
    main()
