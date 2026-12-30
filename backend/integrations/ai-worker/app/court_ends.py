"""Turns the AI's per-player sides back into court halves for ai_events and rallies.

In the pipeline's result "upper" is the player who started in the far half, for the whole match. The website
reads ``player_side``, ``winner_side`` and the scores of a rally as court halves and follows the players across
ends itself, so storing the pipeline's sides unchanged would turn game 2 round twice.
"""
from typing import Any, Dict, List, Tuple

_OTHER = {"upper": "lower", "lower": "upper"}
_POINTS = (
    "player_position_court",
    "opponent_position_court",
    "contact_shuttle_projection_court",
    "landing_position_court_proxy",
)
_AREAS = ("hitting_area_3x3", "landing_area_3x3_proxy")


def _prediction_on_other_half(pred: Dict[str, Any]) -> Dict[str, Any]:
    """The same hit seen from the other end; ``hitter_name`` still names the player who hit it."""
    analytics = dict(pred.get("analytics") or {})
    for key in _POINTS:
        if analytics.get(key):
            x, y = analytics[key]
            analytics[key] = [round(1.0 - x, 5), round(1.0 - y, 5)]
    for key in _AREAS:
        if analytics.get(key):
            analytics[key] = 10 - analytics[key]
    return {**pred, "hitter": _OTHER.get(pred.get("hitter"), pred.get("hitter")), "analytics": analytics}


def to_court_halves(
    predictions: List[Dict[str, Any]], scoreboard: Dict[str, Any]
) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
    """Copies of the predictions and of the scoreboard's rallies with court halves for sides.

    A rally's score becomes the points won from each half so far in its game, the running count the website
    expects: when the players change ends at 11 in game 3, each half keeps its count.
    """
    swapped = {
        rally
        for span in scoreboard.get("ends_swapped") or []
        for rally in range(span["from_rally"], span["to_rally"] + 1)
    }
    hits = [_prediction_on_other_half(p) if int(p.get("rally", 1)) in swapped else p for p in predictions]

    rallies: List[Dict[str, Any]] = []
    game = None
    for rally in scoreboard.get("rallies", []):
        if rally.get("game_number") != game:
            game = rally.get("game_number")
            players = [0, 0]
            halves = [0, 0]
        score = [int(rally.get("score_upper", 0)), int(rally.get("score_lower", 0))]
        won = [score[0] - players[0], score[1] - players[1]]
        players = score
        turned = int(rally.get("rally_id", 0)) in swapped
        halves = [halves[0] + won[turned], halves[1] + won[not turned]]
        row = {**rally, "score_upper": halves[0], "score_lower": halves[1], "score_text": f"{halves[0]} - {halves[1]}"}
        if turned:
            for key in ("server", "winner"):
                row[key] = _OTHER.get(rally.get(key), rally.get(key))
        rallies.append(row)
    return hits, rallies
