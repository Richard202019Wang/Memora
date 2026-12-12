ALTER TABLE accounts ADD COLUMN answer_language VARCHAR(4) NOT NULL DEFAULT 'auto'
    CHECK (answer_language IN ('auto', 'en', 'zh'));
