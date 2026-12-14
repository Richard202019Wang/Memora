-- A citation points at the exact image, audio segment, page or paragraph used by the reader.
ALTER TABLE note_chunks ADD COLUMN attachment_id BIGINT;
ALTER TABLE note_chunks ADD COLUMN segment_ordinal INTEGER;
ALTER TABLE note_chunks ADD CONSTRAINT chunk_segment_fk
    FOREIGN KEY(attachment_id,segment_ordinal) REFERENCES attachment_segments(attachment_id,ordinal)
    MATCH FULL ON DELETE CASCADE;
CREATE INDEX chunks_by_attachment ON note_chunks(attachment_id,segment_ordinal) WHERE attachment_id IS NOT NULL;
