package com.badminton.dto.player;

import java.time.LocalDate;
import java.util.List;

/**
 * How a player's results moved over time: the latest match against the earlier ones, from how their rallies
 * ended. The style radar is not used: it describes how someone plays, not how well.
 *
 * @param opponent       the only opponent counted, or null for all
 * @param rivals         opponents met in at least two usable matches: the fairest comparison
 * @param matches        matches compared, oldest first; the last one is the "latest match"
 * @param skippedMatches analysed matches left out for having too few decided rallies
 */
public record PlayerProgressResponse(
        String player,
        String opponent,
        List<Rival> rivals,
        List<MatchRef> matches,
        int skippedMatches,
        List<Metric> metrics
) {

    public record Rival(String name, int matches) {
    }

    public record MatchRef(Long matchId, String title, LocalDate matchDate, String opponent, boolean owned) {
    }

    /**
     * One thing measured in every match, as a percentage.
     *
     * @param key            WIN_RATE, OWN_ERRORS, WINNERS, SHORT_RALLIES, LONG_RALLIES or STROKE
     * @param stroke         the stroke class when key is STROKE, else null
     * @param higherIsBetter false when a falling percentage is the improvement
     * @param trend          IMPROVING, WORSENING, STABLE (no change beyond chance) or NOT_ENOUGH_DATA
     * @param baseline       the earlier matches pooled; null when they hold too few rallies
     * @param latest         the latest match; null when it holds too few rallies
     */
    public record Metric(
            String key,
            String stroke,
            boolean higherIsBetter,
            String trend,
            Share baseline,
            Share latest,
            List<Point> points
    ) {
    }

    /** count of total rallies, and the rounded percentage. */
    public record Share(int count, int total, int rate) {
    }

    /** rate: null when the match has too few of these rallies to judge. */
    public record Point(Long matchId, int count, int total, Integer rate) {
    }
}
