-- Move each exact original once per notebook, preserving every note ID and OCR result.
CREATE TABLE image_originals (
    owner_name VARCHAR(40) NOT NULL REFERENCES accounts(username) ON DELETE CASCADE,
    digest BYTEA NOT NULL,
    image_bytes BYTEA NOT NULL,
    PRIMARY KEY (owner_name, digest)
);
ALTER TABLE memories ADD COLUMN image_digest BYTEA;
UPDATE memories SET image_digest = HASH('SHA-256', image_bytes) WHERE image_bytes IS NOT NULL;
CREATE INDEX memories_image_digest ON memories (owner_name, image_digest, id);

INSERT INTO image_originals (owner_name, digest, image_bytes)
SELECT m.owner_name, m.image_digest, m.image_bytes
FROM memories m WHERE m.image_digest IS NOT NULL
AND NOT EXISTS (
    SELECT 1 FROM memories previous WHERE previous.owner_name = m.owner_name
    AND previous.image_digest = m.image_digest AND previous.id < m.id
);

ALTER TABLE memories ADD CONSTRAINT memory_original_fk FOREIGN KEY (owner_name, image_digest)
    REFERENCES image_originals(owner_name, digest);
ALTER TABLE memories ADD CONSTRAINT memory_image_fields CHECK ((image_type IS NULL) = (image_digest IS NULL));
-- Refuse to release the inline column unless every byte matches the new original.
UPDATE memories SET image_bytes = NULL WHERE EXISTS (
    SELECT 1 FROM image_originals o WHERE o.owner_name = memories.owner_name
    AND o.digest = memories.image_digest AND o.image_bytes = memories.image_bytes
);
ALTER TABLE memories ADD CONSTRAINT originals_copied CHECK (image_bytes IS NULL);
ALTER TABLE memories DROP COLUMN image_bytes;
