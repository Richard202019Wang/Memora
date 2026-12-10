ALTER TABLE memories ADD COLUMN analysis_status VARCHAR(12) NOT NULL DEFAULT 'ready';
ALTER TABLE memories ADD COLUMN analysis_language VARCHAR(2) NOT NULL DEFAULT '';
ALTER TABLE memories ADD COLUMN analysis_token VARCHAR(36) NOT NULL DEFAULT '';
ALTER TABLE memories ADD COLUMN analysis_attempts INTEGER NOT NULL DEFAULT 0;
ALTER TABLE memories ADD COLUMN analysis_due TIMESTAMP WITH TIME ZONE;
CREATE INDEX memories_analysis_queue ON memories (analysis_status, analysis_due);
