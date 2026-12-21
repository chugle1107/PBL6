package com.badminton.service.match;

import com.badminton.common.exception.ApiException;
import com.badminton.common.exception.ErrorCodes;
import com.badminton.entity.match.Match;
import com.badminton.repository.match.MatchRepository;
import com.badminton.common.security.Permission;
import com.badminton.service.user.RoleService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

/**
 * The one place that decides who may act on a match. Loads the match with its owner in one query; the user is
 * only looked up when they are not the owner, to see if they are an admin.
 */
@Service
@RequiredArgsConstructor
public class MatchAccessService {

    private final MatchRepository matchRepository;
    private final RoleService roleService;

    /** A match that is not deleted, or 404. */
    public Match findActive(Long matchId) {
        return matchRepository.findWithOwnerByIdAndDeletedAtIsNull(matchId)
                .orElseThrow(() -> ApiException.notFound(ErrorCodes.MATCH_NOT_FOUND,
                        "Không tìm thấy trận đấu với ID: " + matchId));
    }

    /** Only the owner: creating highlight reels, starting an analysis. */
    public Match requireOwner(Long matchId, String email) {
        Match match = findActive(matchId);
        if (!isOwner(match, email)) {
            throw ApiException.forbidden("Bạn không có quyền thao tác trên trận đấu này.");
        }
        return match;
    }

    /** The owner or someone allowed to see every match: reading the match and its analysis. */
    public Match requireOwnerOrAdmin(Long matchId, String email) {
        Match match = findActive(matchId);
        requireOwnerOrAdmin(match, email);
        return match;
    }

    /** The owner, or someone whose role allows this on any match: editing, deleting, rerunning its analysis. */
    public Match requireOwnerOr(Long matchId, String email, Permission permission) {
        Match match = findActive(matchId);
        if (!isOwner(match, email) && !roleService.userMay(email, permission)) {
            throw ApiException.forbidden("Bạn không có quyền thao tác trên trận đấu này.");
        }
        return match;
    }

    public void requireOwnerOrAdmin(Match match, String email) {
        if (!isOwner(match, email) && !isAdmin(email)) {
            throw ApiException.forbidden("Bạn không có quyền thao tác trên trận đấu này.");
        }
    }

    private static boolean isOwner(Match match, String email) {
        return email != null && match.getOwner() != null && email.equalsIgnoreCase(match.getOwner().getEmail());
    }

    /** Whoever may see every match in the admin console may open any of them. */
    private boolean isAdmin(String email) {
        return roleService.userMay(email, Permission.ADMIN_MATCH_VIEW);
    }
}
