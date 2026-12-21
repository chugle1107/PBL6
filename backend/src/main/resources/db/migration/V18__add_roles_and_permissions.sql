-- Roles with switchable permissions. users.role keeps the role code; custom codes are longer than 20.
ALTER TABLE users ALTER COLUMN role TYPE VARCHAR(50);

CREATE TABLE roles (
    code        VARCHAR(50)  PRIMARY KEY,
    name        VARCHAR(80)  NOT NULL UNIQUE,
    description VARCHAR(300),
    built_in    BOOLEAN      NOT NULL DEFAULT FALSE,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE TABLE role_permissions (
    role_code  VARCHAR(50) NOT NULL REFERENCES roles (code) ON DELETE CASCADE,
    permission VARCHAR(50) NOT NULL,
    PRIMARY KEY (role_code, permission)
);

-- The two built-in roles. ROLE_ADMIN needs no rows: it always has every permission.
INSERT INTO roles (code, name, description, built_in) VALUES
    ('ROLE_USER', 'Người dùng', 'Tài khoản đăng ký mới. Dùng được mọi tính năng của trang, không vào được trang quản trị.', TRUE),
    ('ROLE_ADMIN', 'Quản trị viên', 'Có mọi quyền. Không sửa được để luôn còn người quản lý hệ thống.', TRUE);

INSERT INTO role_permissions (role_code, permission) VALUES
    ('ROLE_USER', 'MATCH_MANAGE'),
    ('ROLE_USER', 'VIDEO_UPLOAD'),
    ('ROLE_USER', 'ANALYSIS_RUN'),
    ('ROLE_USER', 'HIGHLIGHT_CREATE'),
    ('ROLE_USER', 'SCOUTING_USE'),
    ('ROLE_USER', 'NOTE_WRITE'),
    ('ROLE_USER', 'SHARE_LINK'),
    ('ROLE_USER', 'COACH_CHAT'),
    ('ROLE_USER', 'PROFILE_EDIT');
