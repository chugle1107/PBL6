"""PostgreSQL connection and analysis-status operations."""

from __future__ import annotations

import logging
import threading
import time

import psycopg2

from app.config import settings

logger = logging.getLogger(__name__)


class JobCancelled(BaseException):
    """The user cancelled (or deleted) the analysis while the worker was on it.

    Not an Exception: the pipeline survives any Exception of its progress and focus callbacks, and this
    has to get through it to stop the run.
    """


def get_connection():
    return psycopg2.connect(
        dbname=settings.db_name,
        user=settings.db_user,
        password=settings.db_password,
        host=settings.db_host,
        port=settings.db_port,
    )


def update_analysis_status(
    analysis_id: int,
    status: str,
    error_message: str | None = None,
) -> bool:
    """Return False when the database could not be reached, so the caller can keep the job."""
    try:
        with get_connection() as connection, connection.cursor() as cursor:
            if status == "PROCESSING":
                cursor.execute(
                    """
                    UPDATE ai_analyses
                    SET status = %s, started_at = NOW(), updated_at = NOW()
                    WHERE id = %s AND status IN ('QUEUED', 'PROCESSING')
                    """,
                    (status, analysis_id),
                )
            elif status == "FAILED":
                cursor.execute(
                    """
                    UPDATE ai_analyses
                    SET status = %s, error_message = %s,
                        completed_at = NOW(), updated_at = NOW()
                    WHERE id = %s AND status IN ('QUEUED', 'PROCESSING')
                    """,
                    (status, error_message, analysis_id),
                )
                # The match leaves ANALYZING too, unless another analysis of it is still running.
                cursor.execute(
                    """
                    UPDATE matches m
                    SET status = CASE WHEN EXISTS (
                            SELECT 1 FROM ai_analyses a WHERE a.match_id = m.id AND a.status = 'COMPLETED'
                        ) THEN 'ANALYZED' ELSE 'READY' END,
                        updated_at = NOW()
                    WHERE m.id = (SELECT match_id FROM ai_analyses WHERE id = %s)
                      AND m.status = 'ANALYZING'
                      AND NOT EXISTS (
                        SELECT 1 FROM ai_analyses a
                        WHERE a.match_id = m.id AND a.status IN ('QUEUED', 'PROCESSING')
                      )
                    """,
                    (analysis_id,),
                )
    except Exception:
        logger.exception("Failed to update analysis %s status", analysis_id)
        return False
    return True


class StageReporter:
    """
    Writes the worker's set-up step (downloading with a percent, cutting, loading) to ai_analyses, so the progress
    bar moves before the first analysed second. Best effort: the database is remote, so download percents are sent
    at most every MIN_INTERVAL seconds, and a failure (e.g. a database without the column yet) only stops reporting.
    Raises JobCancelled once the analysis is no longer PROCESSING.
    """

    MIN_INTERVAL = 2.0

    def __init__(self, analysis_id: int):
        self.analysis_id = analysis_id
        self._last: tuple[str, int | None] | None = None
        self._last_at = 0.0
        self._broken = False
        self._writing = threading.Lock()

    def __call__(self, stage: str, percent: float | None = None) -> None:
        # The download calls this from all its threads. One write takes about 2 s when the database is far away,
        # so while a thread writes the others drop their percent and keep downloading.
        if percent is None:
            with self._writing:
                self._report(stage, None)
        elif self._writing.acquire(blocking=False):
            try:
                self._report(stage, percent)
            finally:
                self._writing.release()

    def _report(self, stage: str, percent: float | None) -> None:
        if self._broken:
            return
        value = None if percent is None else max(0, min(100, int(percent)))
        now = time.monotonic()
        if self._last == (stage, value):
            return
        # A new stage is written at once; only percents within the same stage are throttled.
        if self._last is not None and self._last[0] == stage and now - self._last_at < self.MIN_INTERVAL:
            return
        try:
            connection = get_connection()
            try:
                with connection, connection.cursor() as cursor:
                    cursor.execute(
                        """
                        UPDATE ai_analyses
                        SET worker_stage = %s, worker_stage_percent = %s, updated_at = NOW()
                        WHERE id = %s AND status = 'PROCESSING'
                        """,
                        (stage, value, self.analysis_id),
                    )
                    running = cursor.rowcount > 0
            finally:
                connection.close()
        except Exception as e:  # noqa: BLE001 - progress display only
            logger.warning("Could not store worker stage %s for analysis %s: %s", stage, self.analysis_id, e)
            self._broken = True
            return
        if not running:
            raise JobCancelled()
        self._last, self._last_at = (stage, value), time.monotonic()


def fetch_analysis_status(analysis_id: int) -> str | None:
    """The analysis status, None when the row does not exist. Raises when the database is unreachable."""
    with get_connection() as connection, connection.cursor() as cursor:
        cursor.execute("SELECT status FROM ai_analyses WHERE id = %s", (analysis_id,))
        row = cursor.fetchone()
    return row[0] if row else None


def fetch_court_player_names(match_id: int) -> tuple[str, str]:
    """Return (upper, lower) player names so AI insights name real players."""
    try:
        with get_connection() as connection, connection.cursor() as cursor:
            cursor.execute(
                "SELECT player_a_name, player_b_name, upper_player FROM matches WHERE id = %s",
                (match_id,),
            )
            row = cursor.fetchone()
    except Exception:
        logger.exception("Failed to load player names for match %s", match_id)
        row = None
    if not row:
        return "Player Upper", "Player Lower"
    player_a, player_b, upper_player = row
    return (player_a, player_b) if upper_player == "PLAYER_A" else (player_b, player_a)
