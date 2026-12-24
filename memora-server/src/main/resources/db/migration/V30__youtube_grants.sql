-- Only connection state is durable. The key lives outside the database and its backups.
CREATE TABLE youtube_grants (
    owner_name VARCHAR(40) PRIMARY KEY REFERENCES accounts(username) ON DELETE CASCADE,
    grant_id VARCHAR(36) NOT NULL UNIQUE,
    credential TEXT NOT NULL,
    playlist VARCHAR(128),
    minutes INTEGER NOT NULL DEFAULT 30
);
