-- Prepared answers have the same lifetime as the exact text used to derive them.
ALTER TABLE note_chunks ADD COLUMN answer_lines TEXT;
ALTER TABLE note_chunks ADD COLUMN prepare_after TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE note_chunks ADD COLUMN prepare_token UUID;
CREATE INDEX note_chunks_awaiting_answers ON note_chunks (prepare_after, memory_id, ordinal)
    WHERE answer_lines IS NULL;
