CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE note_chunks (
    memory_id BIGINT NOT NULL REFERENCES memories(id) ON DELETE CASCADE,
    ordinal INTEGER NOT NULL,
    model VARCHAR(100) NOT NULL,
    excerpt TEXT NOT NULL,
    embedding vector(1024) NOT NULL,
    PRIMARY KEY (memory_id, ordinal)
);

-- An edit and its invalidation commit together. The next search embeds the new text.
CREATE FUNCTION invalidate_note_chunks() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    DELETE FROM note_chunks WHERE memory_id = NEW.id;
    RETURN NEW;
END;
$$;

CREATE TRIGGER memories_changed AFTER UPDATE OF title, content ON memories
FOR EACH ROW WHEN (OLD.title IS DISTINCT FROM NEW.title OR OLD.content IS DISTINCT FROM NEW.content)
EXECUTE FUNCTION invalidate_note_chunks();
