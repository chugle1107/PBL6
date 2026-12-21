-- V1 only allowed ROLE_USER and ROLE_ADMIN; since V18 a role can be any code in the roles table.
ALTER TABLE users DROP CONSTRAINT IF EXISTS chk_users_role;
