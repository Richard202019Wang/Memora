-- A source can change without a change to the note text or cover.
CREATE TRIGGER attachment_revision_changed AFTER UPDATE OF content_revision ON memories
FOR EACH ROW WHEN (OLD.content_revision IS DISTINCT FROM NEW.content_revision)
EXECUTE FUNCTION invalidate_note_chunks();

-- Reindex migrated images to attach source locators to pre-existing text.
DELETE FROM note_chunks WHERE memory_id IN (SELECT memory_id FROM memory_attachments);
