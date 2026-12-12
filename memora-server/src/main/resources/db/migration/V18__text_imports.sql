-- Keep a small per-request receipt after each successful or stopped import.
CREATE TABLE text_imports (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    owner_name VARCHAR(40) NOT NULL REFERENCES accounts(username) ON DELETE CASCADE,
    request_id UUID NOT NULL,
    fingerprint CHAR(64) NOT NULL,
    total INTEGER NOT NULL CHECK (total BETWEEN 1 AND 50),
    saved INTEGER NOT NULL DEFAULT 0 CHECK (saved BETWEEN 0 AND total),
    state VARCHAR(10) NOT NULL DEFAULT 'pending' CHECK (state IN ('pending', 'complete', 'paused', 'stopped')),
    attempts INTEGER NOT NULL DEFAULT 0,
    next_due TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (owner_name, request_id)
);
CREATE INDEX text_imports_work ON text_imports(state, next_due, id);
CREATE INDEX text_imports_recent ON text_imports(owner_name, id DESC);

-- Remove each temporary copy in the same commit that writes its note.
CREATE TABLE text_import_items (
    import_id BIGINT NOT NULL REFERENCES text_imports(id) ON DELETE CASCADE,
    ordinal INTEGER NOT NULL,
    title VARCHAR(120) NOT NULL,
    content VARCHAR(10000) NOT NULL,
    PRIMARY KEY (import_id, ordinal)
);
