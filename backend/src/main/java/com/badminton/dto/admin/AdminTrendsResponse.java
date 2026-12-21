package com.badminton.dto.admin;

import java.time.LocalDate;
import java.util.List;

/** Day by day activity over the last N days, in Vietnamese time, oldest day first. */
public record AdminTrendsResponse(int days, String timeZone, List<Day> series) {

    public record Day(LocalDate date, long newUsers, long newMatches, long completedAnalyses,
                      long failedAnalyses, long coachQuestions) {}
}
