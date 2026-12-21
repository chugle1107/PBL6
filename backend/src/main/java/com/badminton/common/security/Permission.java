package com.badminton.common.security;

import java.util.EnumSet;
import java.util.List;
import java.util.Set;

/**
 * Every action a role can be allowed. The names are stored in role_permissions and checked with
 * {@code @PreAuthorize("hasAuthority('...')")} on the endpoints; reading one's own data needs no permission.
 * A permission may require others (publishing needs seeing the matches); saving a role adds them.
 */
public enum Permission {

    MATCH_MANAGE(Group.USER, "Tạo và sửa trận", "Tạo trận mới, sửa thông tin và xóa trận của mình"),
    VIDEO_UPLOAD(Group.USER, "Tải video lên", "Tải video hoặc gắn link YouTube cho trận của mình"),
    ANALYSIS_RUN(Group.USER, "Chạy phân tích AI", "Gửi, chạy lại và hủy phân tích AI trận của mình"),
    HIGHLIGHT_CREATE(Group.USER, "Tạo highlight", "Tạo và xóa video highlight từ trận đã phân tích"),
    SCOUTING_USE(Group.USER, "Báo cáo trinh sát", "Tạo, sửa, tạo lại và xóa báo cáo trinh sát đối thủ"),
    NOTE_WRITE(Group.USER, "Ghi chú trận", "Viết và xóa ghi chú huấn luyện trên trận"),
    SHARE_LINK(Group.USER, "Chia sẻ bằng link", "Mở link cho người ngoài xem báo cáo và ghi chú"),
    COACH_CHAT(Group.USER, "Hỏi huấn luyện viên AI", "Chat với huấn luyện viên AI khi đã đăng nhập"),
    PROFILE_EDIT(Group.USER, "Sửa hồ sơ", "Đổi tên, thông tin cá nhân và ảnh đại diện"),

    ADMIN_ACCESS(Group.ADMIN, "Vào trang quản trị", "Xem tổng quan, số liệu và tình trạng hệ thống"),
    ADMIN_MATCH_VIEW(Group.ADMIN, "Xem mọi trận", "Xem trận của mọi người, kể cả trận chưa công khai", ADMIN_ACCESS),
    ADMIN_MATCH_PUBLISH(Group.ADMIN, "Công khai trận", "Công khai và gỡ công khai trận trên thư viện", ADMIN_MATCH_VIEW),
    ADMIN_MATCH_EDIT(Group.ADMIN, "Sửa trận của người khác", "Sửa thông tin và thay video của bất kỳ trận nào", ADMIN_MATCH_VIEW),
    ADMIN_MATCH_DELETE(Group.ADMIN, "Xóa trận", "Chuyển trận vào thùng rác và khôi phục", ADMIN_MATCH_VIEW),
    ADMIN_USER_VIEW(Group.ADMIN, "Xem người dùng", "Xem danh sách tài khoản và hoạt động của từng người", ADMIN_ACCESS),
    ADMIN_USER_LOCK(Group.ADMIN, "Khóa tài khoản", "Khóa và mở khóa tài khoản người dùng", ADMIN_USER_VIEW),
    ADMIN_AI_VIEW(Group.ADMIN, "Xem phân tích AI", "Theo dõi các phiên phân tích AI của mọi người", ADMIN_ACCESS),
    ADMIN_AI_MANAGE(Group.ADMIN, "Điều khiển phân tích AI", "Chạy lại và hủy phiên phân tích của mọi người", ADMIN_AI_VIEW),
    ADMIN_CONTENT_VIEW(Group.ADMIN, "Xem nội dung chia sẻ", "Xem báo cáo đang chia sẻ và video highlight", ADMIN_ACCESS),
    ADMIN_CONTENT_MANAGE(Group.ADMIN, "Gỡ nội dung", "Tắt link chia sẻ báo cáo và xóa video highlight", ADMIN_CONTENT_VIEW),
    ADMIN_AUDIT_VIEW(Group.ADMIN, "Xem nhật ký quản trị", "Xem ai đã làm gì trong trang quản trị", ADMIN_ACCESS),
    ADMIN_ROLE_MANAGE(Group.ADMIN, "Quản lý vai trò",
            "Tạo vai trò, bật tắt quyền và đổi vai trò người dùng. Người có quyền này tự cấp được mọi quyền khác", ADMIN_USER_VIEW);

    public enum Group { USER, ADMIN }

    private final Group group;
    private final String label;
    private final String description;
    private final Permission requires;

    Permission(Group group, String label, String description) {
        this(group, label, description, null);
    }

    Permission(Group group, String label, String description, Permission requires) {
        this.group = group;
        this.label = label;
        this.description = description;
        this.requires = requires;
    }

    public Group group() { return group; }
    public String label() { return label; }
    public String description() { return description; }
    public Permission requires() { return requires; }

    /** What a new account gets: every feature of the site, nothing of the admin console. */
    public static Set<Permission> userDefaults() {
        return EnumSet.copyOf(List.of(values()).stream().filter(p -> p.group == Group.USER).toList());
    }

    /** The names given plus whatever they require; unknown names are dropped. */
    public static Set<Permission> withRequirements(Iterable<String> names) {
        Set<Permission> result = EnumSet.noneOf(Permission.class);
        for (String name : names) {
            for (Permission p : values()) {
                if (p.name().equals(name)) {
                    for (Permission q = p; q != null; q = q.requires) result.add(q);
                }
            }
        }
        return result;
    }
}
