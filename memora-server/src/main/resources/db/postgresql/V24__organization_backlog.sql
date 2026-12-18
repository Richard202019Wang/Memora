CREATE INDEX pending_organization ON memories(id DESC, organize_after)
    WHERE organized_revision <> content_revision AND analysis_status <> 'pending';

-- Release the lease when a new revision supersedes a pending job.
CREATE FUNCTION reset_organization_lease() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    NEW.organize_after := CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$;
CREATE TRIGGER fresh_organization BEFORE UPDATE OF content_revision ON memories
FOR EACH ROW WHEN (OLD.content_revision IS DISTINCT FROM NEW.content_revision)
EXECUTE FUNCTION reset_organization_lease();
