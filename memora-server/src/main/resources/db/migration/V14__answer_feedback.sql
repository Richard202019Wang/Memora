-- References survive deletion as tombstones. No copied title, text or image is stored.
ALTER TABLE memories ADD COLUMN content_revision BIGINT NOT NULL DEFAULT 0;

CREATE TABLE answer_feedback (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    owner_name VARCHAR(40) NOT NULL REFERENCES accounts(username) ON DELETE CASCADE,
    question VARCHAR(500) NOT NULL,
    kind VARCHAR(10) NOT NULL CHECK (kind IN ('helpful', 'incorrect', 'correction')),
    answer VARCHAR(2000) NOT NULL,
    reason VARCHAR(1000) NOT NULL,
    revision BIGINT NOT NULL DEFAULT 1,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (owner_name, question)
);

CREATE TABLE feedback_sources (
    feedback_id BIGINT NOT NULL REFERENCES answer_feedback(id) ON DELETE CASCADE,
    ordinal INTEGER NOT NULL,
    memory_id BIGINT REFERENCES memories(id) ON DELETE SET NULL,
    content_revision BIGINT NOT NULL,
    rejected BOOLEAN NOT NULL,
    PRIMARY KEY (feedback_id, ordinal)
);

CREATE INDEX feedback_memory ON feedback_sources(memory_id);
