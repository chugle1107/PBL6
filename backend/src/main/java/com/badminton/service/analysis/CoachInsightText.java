package com.badminton.service.analysis;

import com.badminton.dto.match.MatchResult;
import com.badminton.entity.analysis.AiEvent;
import com.badminton.entity.match.Match;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

/**
 * Brings the sentences the AI worker wrote into coach_insights up to date with the match. They are written once,
 * with the player names and the score of that moment, while the owner can later rename the players, say that the
 * other one started on the upper half, or give the starting score.
 */
final class CoachInsightText {

    /** The overview's opening sentence; group 1 says where the score came from. */
    private static final Pattern FINAL_SCORE = Pattern.compile(
            "^Cuối video, ván \\d+: .*? (\\((?:đọc từ bảng điểm trên video|AI tự đếm, không phải tỉ số chính thức)\\))\\.");

    private CoachInsightText() {
    }

    /** insights: a list of {category, target, insight}, or {insights: [...]}; other shapes are returned as they are. */
    static Object current(Object insights, Match match, List<AiEvent> events, MatchResult result) {
        if (insights instanceof Map<?, ?> wrapper && wrapper.get("insights") instanceof List<?> list) {
            return Map.of("insights", current(list, match, events, result));
        }
        if (!(insights instanceof List<?> list)) {
            return insights;
        }
        Map<String, String> names = renamed(match, events);
        return list.stream().map(item -> item instanceof Map<?, ?> insight ? update(insight, names, match, result) : item)
                .toList();
    }

    private static Map<Object, Object> update(Map<?, ?> insight, Map<String, String> names, Match match, MatchResult result) {
        Map<Object, Object> updated = new HashMap<>(insight);
        updated.computeIfPresent("target", (k, v) -> replaceNames(v.toString(), names));
        updated.computeIfPresent("insight", (k, v) -> withResult(replaceNames(v.toString(), names), match, result));
        return updated;
    }

    /** Name written by the worker to the name of the player on that half now; empty when nothing changed. */
    private static Map<String, String> renamed(Match match, List<AiEvent> events) {
        String writtenUpper = writtenName(events, "UPPER");
        String writtenLower = writtenName(events, "LOWER");
        boolean aOnUpper = !"PLAYER_B".equalsIgnoreCase(match.getUpperPlayer());
        String upper = aOnUpper ? match.getPlayerAName() : match.getPlayerBName();
        String lower = aOnUpper ? match.getPlayerBName() : match.getPlayerAName();
        if (writtenUpper == null || writtenLower == null || writtenUpper.equals(writtenLower) || upper == null || lower == null
                || (writtenUpper.equals(upper) && writtenLower.equals(lower))) {
            return Map.of();
        }
        return Map.of(writtenUpper, upper, writtenLower, lower);
    }

    private static String writtenName(List<AiEvent> events, String side) {
        return events.stream()
                .filter(e -> side.equalsIgnoreCase(e.getPlayerSide()))
                .map(AiEvent::getHitterName)
                .filter(Objects::nonNull)
                .collect(Collectors.groupingBy(name -> name, Collectors.counting()))
                .entrySet().stream().max(Map.Entry.comparingByValue()).map(Map.Entry::getKey).orElse(null);
    }

    /** Both names in one pass, so that swapping two names does not turn the first one back. */
    private static String replaceNames(String text, Map<String, String> names) {
        if (names.isEmpty()) {
            return text;
        }
        String either = names.keySet().stream()
                .sorted((a, b) -> b.length() - a.length())
                .map(Pattern::quote)
                .collect(Collectors.joining("|"));
        return Pattern.compile("(?<![\\p{L}\\p{N}])(?:" + either + ")(?![\\p{L}\\p{N}])").matcher(text)
                .replaceAll(m -> Matcher.quoteReplacement(names.get(m.group())));
    }

    private static String withResult(String text, Match match, MatchResult result) {
        Matcher score = FINAL_SCORE.matcher(text);
        if (result == null || result.games().isEmpty() || !score.find()) {
            return text;
        }
        boolean estimated = result.games().stream().anyMatch(MatchResult.GameScore::estimated);
        return resultSentence(match, result) + (estimated ? " (tỉ số AI ước tính)" : "") + " " + score.group(1) + "." + text.substring(score.end());
    }

    private static String resultSentence(Match match, MatchResult result) {
        String a = match.getPlayerAName();
        String b = match.getPlayerBName();
        List<MatchResult.GameScore> games = result.games();
        if (result.winner() != null) {
            boolean aWon = "PLAYER_A".equals(result.winner());
            return (aWon ? a : b) + " thắng " + (aWon ? b : a) + " " + games.stream()
                    .map(g -> aWon ? g.scoreA() + "–" + g.scoreB() : g.scoreB() + "–" + g.scoreA())
                    .collect(Collectors.joining(", "));
        }
        MatchResult.GameScore last = games.get(games.size() - 1);
        int number = (match.getStartGame() != null ? match.getStartGame() : 1) + games.size() - 1;
        String state = last.scoreA() == last.scoreB() ? "hai bên đang hòa"
                : (last.scoreA() > last.scoreB() ? a : b) + (last.finished() ? " thắng ván" : " đang dẫn");
        return "Cuối video, ván " + number + ": " + a + " " + last.scoreA() + "–" + last.scoreB() + " " + b + ", " + state;
    }
}
