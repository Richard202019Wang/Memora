CREATE TRIGGER recognized_text_changed AFTER UPDATE OF ocr_text ON memories
FOR EACH ROW WHEN (OLD.ocr_text IS DISTINCT FROM NEW.ocr_text)
EXECUTE FUNCTION invalidate_note_chunks();
