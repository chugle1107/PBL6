-- When the owner was emailed about the end of an analysis; NULL = not yet.
ALTER TABLE ai_analyses ADD COLUMN notified_at TIMESTAMPTZ;

-- Analyses that had already ended before this feature are not announced.
UPDATE ai_analyses SET notified_at = NOW() WHERE status IN ('COMPLETED', 'FAILED');
