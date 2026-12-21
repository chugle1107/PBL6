package com.badminton.dto.admin;

import java.util.List;

/** Every analysis of one match, newest first, and what admins did to it. */
public record AdminMatchActivityResponse(List<AdminAnalysisResponse> analyses, List<AdminAuditEntryResponse> adminHistory) {}
