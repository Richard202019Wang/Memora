-- Pairing codes and the local helper's capabilities are stored only as SHA-256 digests.
CREATE TABLE source_connections (
    owner_name VARCHAR(40) NOT NULL REFERENCES accounts(username) ON DELETE CASCADE,
    provider VARCHAR(32) NOT NULL,
    pairing_hash VARCHAR(64) UNIQUE,
    pairing_until TIMESTAMP WITH TIME ZONE,
    token_hash VARCHAR(64) UNIQUE,
    account_key VARCHAR(64),
    interval_minutes INTEGER DEFAULT 0 NOT NULL,
    state VARCHAR(24) DEFAULT 'disconnected' NOT NULL,
    active_run VARCHAR(36),
    last_seen TIMESTAMP WITH TIME ZONE,
    last_sync TIMESTAMP WITH TIME ZONE,
    last_full TIMESTAMP WITH TIME ZONE,
    expected INTEGER,
    partial_inventory BOOLEAN NOT NULL DEFAULT FALSE,
    scanned INTEGER DEFAULT 0 NOT NULL,
    failed INTEGER DEFAULT 0 NOT NULL,
    PRIMARY KEY(owner_name,provider)
);

-- Retain a receipt after local deletion. Replaying a scan must never resurrect a deleted note.
CREATE TABLE source_receipts (
    owner_name VARCHAR(40) NOT NULL,
    provider VARCHAR(32) NOT NULL,
    account_key VARCHAR(64) NOT NULL,
    item_key VARCHAR(192) NOT NULL,
    memory_id BIGINT UNIQUE REFERENCES memories(id) ON DELETE SET NULL,
    PRIMARY KEY(owner_name,provider,account_key,item_key),
    FOREIGN KEY(owner_name,provider) REFERENCES source_connections(owner_name,provider) ON DELETE CASCADE
);

ALTER TABLE memories ADD COLUMN source_provider VARCHAR(32);
ALTER TABLE memories ADD COLUMN source_author VARCHAR(256);
ALTER TABLE memories ADD COLUMN source_kind VARCHAR(16);
ALTER TABLE memories ADD COLUMN source_link VARCHAR(2048);
CREATE INDEX source_browse ON memories(owner_name,source_provider,id);
