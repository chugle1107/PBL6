package com.badminton.controller.admin;

import com.badminton.dto.admin.AdminDashboardResponse;
import com.badminton.dto.admin.AdminTrendsResponse;
import com.badminton.dto.admin.SystemHealthResponse;
import com.badminton.service.admin.AdminDashboardService;
import com.badminton.service.admin.AdminSystemService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping({"/api/admin/dashboard", "/api/v1/admin/dashboard"})
@RequiredArgsConstructor
public class AdminDashboardController {

    private final AdminDashboardService adminDashboardService;
    private final AdminSystemService adminSystemService;

    @PreAuthorize("hasAuthority('ADMIN_ACCESS')")

    @GetMapping
    public ResponseEntity<AdminDashboardResponse> getDashboardMetrics() {
        AdminDashboardResponse response = adminDashboardService.getDashboardMetrics();
        return ResponseEntity.ok(response);
    }

    /** Whether the workers are listening, what is waiting, how fast analyses run, what storage holds. */
    @PreAuthorize("hasAuthority('ADMIN_ACCESS')")
    @GetMapping("/system")
    public ResponseEntity<SystemHealthResponse> getSystemHealth() {
        return ResponseEntity.ok(adminSystemService.health());
    }

    /** Day by day activity over the last 7 to 90 days. */
    @PreAuthorize("hasAuthority('ADMIN_ACCESS')")
    @GetMapping("/trends")
    public ResponseEntity<AdminTrendsResponse> getTrends(@RequestParam(defaultValue = "30") int days) {
        return ResponseEntity.ok(adminSystemService.trends(days));
    }
}
