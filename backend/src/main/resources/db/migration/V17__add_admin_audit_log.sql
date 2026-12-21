-- What admins did: publish, unpublish, delete and restore a match, lock and unlock an account, retry and
-- cancel an analysis, turn a share link off, delete a highlight. The label keeps the target readable after
-- the target itself is gone; the detail holds the reason an admin gave, such as why an account was locked.
CREATE TABLE admin_audit_log (
    id BIGSERIAL PRIMARY KEY,
    admin_email VARCHAR(255) NOT NULL,
    action VARCHAR(40) NOT NULL,
    target_type VARCHAR(20) NOT NULL,
    target_id BIGINT,
    target_label VARCHAR(300),
    detail TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_admin_audit_log_created ON admin_audit_log (created_at DESC);
CREATE INDEX idx_admin_audit_log_target ON admin_audit_log (target_type, target_id, created_at DESC);
