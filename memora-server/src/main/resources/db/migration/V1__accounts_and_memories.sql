CREATE TABLE accounts (
    username VARCHAR(40) PRIMARY KEY,
    password_hash VARCHAR(255) NOT NULL
);

CREATE TABLE memories (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    owner_name VARCHAR(40) NOT NULL REFERENCES accounts(username),
    title VARCHAR(120) NOT NULL,
    content VARCHAR(10000) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX memories_owner_recent ON memories (owner_name, id DESC);
