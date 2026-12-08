ALTER TABLE accounts ADD COLUMN email VARCHAR(254) UNIQUE;
ALTER TABLE accounts ADD COLUMN verified_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE accounts ADD COLUMN external_id VARCHAR(64) UNIQUE;
ALTER TABLE accounts ALTER COLUMN password_hash DROP NOT NULL;

-- Reserve all old names without merging existing case variants.
CREATE TABLE reserved_names (name_key VARCHAR(40) PRIMARY KEY);
INSERT INTO reserved_names SELECT DISTINCT LOWER(username) FROM accounts;
