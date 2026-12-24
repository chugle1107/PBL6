package com.badminton.service.admin;

import com.badminton.service.analysis.AnalysisMapper;
import com.badminton.common.dto.PaginationMeta;
import com.badminton.dto.admin.AdminMatchActivityResponse;
import com.badminton.dto.admin.PagedAnalysisResponse;
import com.badminton.entity.analysis.AiAnalysis;
import com.badminton.repository.analysis.AiAnalysisRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** The admin AI monitor: every analysis, newest first. Retrying one goes through AnalysisService. */
@Service
@RequiredArgsConstructor
public class AdminAnalysisService {

    private final AiAnalysisRepository aiAnalysisRepository;
    private final AnalysisMapper mapper;
    private final AdminAuditService auditService;

    /** The match drawer: its analyses and its admin history. */
    @Transactional(readOnly = true)
    public AdminMatchActivityResponse activityOf(Long matchId) {
        return new AdminMatchActivityResponse(
                aiAnalysisRepository.findByMatchIdOrderByCreatedAtDesc(matchId).stream().map(mapper::toAdminResponse).toList(),
                auditService.historyOf(AdminAuditService.MATCH, matchId));
    }

    @Transactional(readOnly = true)
    public PagedAnalysisResponse getAllAnalyses(String status, boolean currentOnly, int page, int size) {
        Pageable pageable = PageRequest.of(Math.max(page, 0), Math.min(Math.max(size, 1), 100));
        Page<AiAnalysis> analyses;
        if (status == null || status.isBlank() || "ALL".equalsIgnoreCase(status.trim())) {
            analyses = aiAnalysisRepository.findAllByOrderByCreatedAtDesc(pageable);
        } else if (currentOnly) {
            analyses = aiAnalysisRepository.findByStatusIgnoreCaseAndIsCurrentTrueAndMatchDeletedAtIsNullOrderByCreatedAtDesc(
                    status.trim(), pageable);
        } else {
            analyses = aiAnalysisRepository.findByStatusIgnoreCaseOrderByCreatedAtDesc(status.trim(), pageable);
        }

        return PagedAnalysisResponse.builder()
                .data(analyses.getContent().stream().map(mapper::toAdminResponse).toList())
                .pagination(PaginationMeta.builder()
                        .page(analyses.getNumber())
                        .size(analyses.getSize())
                        .totalElements(analyses.getTotalElements())
                        .totalPages(analyses.getTotalPages())
                        .build())
                .build();
    }
}
