CREATE TABLE feedback_vectors (
    feedback_id BIGINT PRIMARY KEY REFERENCES answer_feedback(id) ON DELETE CASCADE,
    model VARCHAR(100) NOT NULL,
    embedding vector(1024) NOT NULL
);
