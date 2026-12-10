CREATE TRIGGER photo_description_changed AFTER UPDATE OF photo_description ON memories
FOR EACH ROW WHEN (OLD.photo_description IS DISTINCT FROM NEW.photo_description)
EXECUTE FUNCTION invalidate_note_chunks();
