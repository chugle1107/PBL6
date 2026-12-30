from app.court_ends import to_court_halves


def _rally(rally_id, game, upper, lower, winner):
    return {"rally_id": rally_id, "game_number": game, "score_upper": upper, "score_lower": lower,
            "winner": winner, "server": "upper"}


def test_hits_of_a_swapped_rally_go_back_to_the_half_they_were_played_from():
    hit = {"rally": 2, "hitter": "upper", "hitter_name": "An",
           "analytics": {"player_position_court": [0.2, 0.1], "opponent_position_court": None, "hitting_area_3x3": 1}}
    hits, _ = to_court_halves([{**hit, "rally": 1}, hit], {"ends_swapped": [{"from_rally": 2, "to_rally": 2}]})

    assert hits[0] == {**hit, "rally": 1}
    assert (hits[1]["hitter"], hits[1]["hitter_name"]) == ("lower", "An")
    assert hits[1]["analytics"] == {"player_position_court": [0.8, 0.9], "opponent_position_court": None,
                                    "hitting_area_3x3": 9}
    assert hit["hitter"] == "upper"


def test_scores_are_counted_per_half():
    board = {"ends_swapped": [{"from_rally": 2, "to_rally": 2}, {"from_rally": 4, "to_rally": 4}],
             "rallies": [_rally(1, 1, 1, 0, "upper"), _rally(2, 2, 1, 0, "upper"),
                         _rally(3, 3, 11, 8, "upper"), _rally(4, 3, 12, 8, "upper")]}
    _, rallies = to_court_halves([], board)

    assert [(r["score_upper"], r["score_lower"], r["winner"], r["server"]) for r in rallies] == [
        (1, 0, "upper", "upper"), (0, 1, "lower", "lower"), (11, 8, "upper", "upper"), (11, 9, "lower", "lower")]


def test_nothing_changes_without_a_change_of_ends():
    predictions, board = [{"rally": 1, "hitter": "lower"}], {"rallies": [_rally(1, 1, 0, 1, "lower")]}
    hits, rallies = to_court_halves(predictions, board)

    assert hits == predictions
    assert rallies == [{**board["rallies"][0], "score_text": "0 - 1"}]
