-- Notes a coach writes at a moment of a match video. Private to their author; a share link opens all of the
-- author's notes on one match, read-only, to anyone who has it.

CREATE TABLE match_notes (
    id BIGSERIAL PRIMARY KEY,
    match_id BIGINT NOT NULL,
    author_id BIGINT NOT NULL,
    time_seconds NUMERIC(10, 2) NOT NULL,  -- seconds of the original video
    body VARCHAR(500) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_match_notes_match FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE,
    CONSTRAINT fk_match_notes_author FOREIGN KEY (author_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT chk_match_notes_time CHECK (time_seconds >= 0)
);

CREATE INDEX idx_match_notes_match_author ON match_notes(match_id, author_id, time_seconds);

CREATE TABLE match_note_shares (
    id BIGSERIAL PRIMARY KEY,
    match_id BIGINT NOT NULL,
    author_id BIGINT NOT NULL,
    token VARCHAR(64) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_match_note_shares_match FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE,
    CONSTRAINT fk_match_note_shares_author FOREIGN KEY (author_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT uq_match_note_shares_token UNIQUE (token),
    CONSTRAINT uq_match_note_shares_match_author UNIQUE (match_id, author_id)
);
