package com.badminton.service.player;

import com.badminton.common.dto.ErrorType;
import com.badminton.common.exception.ApiException;
import com.badminton.dto.player.PlayerProgressResponse;
import com.badminton.dto.player.PlayerProgressResponse.MatchRef;
import com.badminton.dto.player.PlayerProgressResponse.Metric;
import com.badminton.dto.player.PlayerProgressResponse.Point;
import com.badminton.dto.player.PlayerProgressResponse.Rival;
import com.badminton.dto.player.PlayerProgressResponse.Share;
import com.badminton.entity.user.User;
import com.badminton.repository.player.PlayerStatsRepository;
import com.badminton.repository.player.PlayerStatsRepository.MatchRow;
import com.badminton.repository.player.PlayerStatsRepository.RallyResult;
import com.badminton.repository.user.UserRepository;
import com.badminton.util.PlayerKey;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.function.Predicate;
import java.util.stream.Collectors;

/** Whether a player is getting better: their latest match against the earlier ones the viewer may see. */
@Service
@RequiredArgsConstructor
public class PlayerProgressService {

    private static final long GUEST = -1L;
    private static final int MAX_NAME_LENGTH = 100;
    /** A match with fewer decided rallies (a short clip) is not compared. */
    static final int MIN_RALLIES = 15;
    private static final int MIN_BUCKET_RALLIES = 8;
    private static final int MIN_STROKE_RALLIES = 5;
    /** Rates are shown from fewer rallies, but "better" or "worse" is only said from this many on each side. */
    private static final int MIN_TREND_RALLIES = 10;
    /** Smallest change, in percentage points, worth telling the player about. */
    private static final double MIN_CHANGE = 5;

    private final PlayerStatsRepository playerStatsRepository;
    private final UserRepository userRepository;

    @Transactional(readOnly = true)
    public PlayerProgressResponse forViewer(String viewerEmail, String name, String opponent) {
        String key = name == null ? "" : name.trim().toLowerCase(Locale.ROOT);
        if (key.isEmpty() || key.length() > MAX_NAME_LENGTH || (opponent != null && opponent.length() > MAX_NAME_LENGTH)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, ErrorType.VALIDATION, "ERR_INVALID_PLAYER_NAME",
                    "Tên vận động viên không hợp lệ");
        }
        long viewerId = viewerId(viewerEmail);
        List<MatchRow> rows = playerStatsRepository.findMatches(viewerId, key);
        if (rows.isEmpty()) {
            throw new ApiException(HttpStatus.NOT_FOUND, ErrorType.SYSTEM, "ERR_PLAYER_NOT_FOUND",
                    "Không tìm thấy vận động viên trong các trận bạn được xem");
        }
        return build(rows, playerStatsRepository.findRallyResults(viewerId, key), opponent);
    }

    /** Pure: the comparison from the player's matches and their decided rallies. */
    static PlayerProgressResponse build(List<MatchRow> rows, List<RallyResult> results, String opponent) {
        Map<Long, List<RallyResult>> byMatch = results.stream().collect(Collectors.groupingBy(RallyResult::matchId));
        List<MatchRow> analyzed = rows.stream()
                .filter(r -> r.analysisId() != null)
                .sorted(Comparator.comparing(MatchRow::matchDate, Comparator.nullsFirst(Comparator.naturalOrder()))
                        .thenComparing(MatchRow::matchId))
                .toList();
        List<MatchRow> usable = analyzed.stream()
                .filter(r -> byMatch.getOrDefault(r.matchId(), List.of()).size() >= MIN_RALLIES)
                .toList();

        List<Rival> rivals = usable.stream()
                .collect(Collectors.groupingBy(r -> PlayerKey.of(r.opponent()), LinkedHashMap::new, Collectors.toList()))
                .values().stream()
                .filter(list -> list.size() >= 2)
                .map(list -> new Rival(list.get(0).opponent(), list.size()))
                .sorted(Comparator.comparingInt(Rival::matches).reversed())
                .toList();

        String only = opponent == null || opponent.isBlank() ? null : opponent.trim();
        Predicate<MatchRow> counted = r -> only == null || PlayerKey.of(only).equals(PlayerKey.of(r.opponent()));
        List<MatchRow> compared = usable.stream().filter(counted).toList();
        int skipped = (int) analyzed.stream().filter(counted).count() - compared.size();

        List<List<RallyResult>> rallies = compared.stream().map(r -> byMatch.get(r.matchId())).toList();
        List<Metric> metrics = new ArrayList<>();
        if (!compared.isEmpty()) {
            metrics.add(metric("WIN_RATE", null, true, MIN_RALLIES, compared, rallies, r -> true, RallyResult::won));
            metrics.add(metric("OWN_ERRORS", null, false, MIN_RALLIES, compared, rallies,
                    r -> true, r -> r.byPlayer() && !r.won()));
            metrics.add(metric("WINNERS", null, true, MIN_RALLIES, compared, rallies,
                    r -> true, r -> r.byPlayer() && r.won()));
            metrics.add(metric("SHORT_RALLIES", null, true, MIN_BUCKET_RALLIES, compared, rallies,
                    r -> r.strokes() <= 4, RallyResult::won));
            metrics.add(metric("LONG_RALLIES", null, true, MIN_BUCKET_RALLIES, compared, rallies,
                    r -> r.strokes() >= 10, RallyResult::won));
            rallies.stream().flatMap(List::stream)
                    .filter(r -> r.byPlayer() && r.stroke() != null && !"UNKNOWN".equalsIgnoreCase(r.stroke()))
                    .collect(Collectors.groupingBy(r -> r.stroke().toUpperCase(Locale.ROOT), Collectors.counting()))
                    .entrySet().stream()
                    .sorted(Map.Entry.<String, Long>comparingByValue().reversed().thenComparing(Map.Entry.comparingByKey()))
                    .map(e -> metric("STROKE", e.getKey(), true, MIN_STROKE_RALLIES, compared, rallies,
                            r -> r.byPlayer() && e.getKey().equalsIgnoreCase(r.stroke()), RallyResult::won))
                    // A stroke that rarely ends a rally in the latest match has nothing to show.
                    .filter(m -> m.latest() != null)
                    .forEach(metrics::add);
        }

        return new PlayerProgressResponse(rows.get(0).playerName(), only, rivals,
                compared.stream().map(r -> new MatchRef(r.matchId(), r.title(), r.matchDate(), r.opponent(), r.owned())).toList(),
                skipped, metrics);
    }

    /** within: the rallies the percentage is taken of; hit: the ones that count towards it. */
    private static Metric metric(String key, String stroke, boolean higherIsBetter, int minimum,
                                 List<MatchRow> matches, List<List<RallyResult>> rallies,
                                 Predicate<RallyResult> within, Predicate<RallyResult> hit) {
        List<Point> points = new ArrayList<>();
        int earlierCount = 0;
        int earlierTotal = 0;
        for (int i = 0; i < matches.size(); i++) {
            List<RallyResult> in = rallies.get(i).stream().filter(within).toList();
            int count = (int) in.stream().filter(hit).count();
            Share share = share(count, in.size(), minimum);
            points.add(new Point(matches.get(i).matchId(), count, in.size(), share == null ? null : share.rate()));
            if (i < matches.size() - 1) {
                earlierCount += count;
                earlierTotal += in.size();
            }
        }
        Point last = points.get(points.size() - 1);
        Share latest = share(last.count(), last.total(), minimum);
        Share baseline = share(earlierCount, earlierTotal, minimum);
        return new Metric(key, stroke, higherIsBetter, trend(baseline, latest, higherIsBetter), baseline, latest, points);
    }

    private static Share share(int count, int total, int minimum) {
        return total < minimum ? null : new Share(count, total, (int) Math.round(100.0 * count / total));
    }

    /**
     * A change counts only when it is larger than both {@link #MIN_CHANGE} and one standard error of the
     * difference, so a few lucky rallies in a small sample are not called progress.
     */
    static String trend(Share baseline, Share latest, boolean higherIsBetter) {
        if (baseline == null || latest == null
                || baseline.total() < MIN_TREND_RALLIES || latest.total() < MIN_TREND_RALLIES) {
            return "NOT_ENOUGH_DATA";
        }
        double before = (double) baseline.count() / baseline.total();
        double after = (double) latest.count() / latest.total();
        double pooled = (double) (baseline.count() + latest.count()) / (baseline.total() + latest.total());
        double error = Math.sqrt(pooled * (1 - pooled) * (1.0 / baseline.total() + 1.0 / latest.total()));
        double change = after - before;
        if (Math.abs(change) * 100 < MIN_CHANGE || Math.abs(change) < error) {
            return "STABLE";
        }
        return (change > 0) == higherIsBetter ? "IMPROVING" : "WORSENING";
    }

    private long viewerId(String email) {
        if (email == null || email.isBlank()) {
            return GUEST;
        }
        return userRepository.findByEmail(email).map(User::getId).orElse(GUEST);
    }
}
