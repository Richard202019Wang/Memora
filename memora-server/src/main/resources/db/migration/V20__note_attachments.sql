-- V17's blob store remains the single copy of each owner's original bytes.
-- Keep the existing memory columns as a compatible projection of the cover.
ALTER TABLE memories ADD CONSTRAINT memory_owner_id UNIQUE(owner_name, id);
-- Editor conflicts concern user changes only. OCR and extraction still advance
-- content_revision to expire search evidence, even if the cover stays the same.
ALTER TABLE memories ADD COLUMN edit_revision BIGINT NOT NULL DEFAULT 0;
UPDATE memories SET edit_revision=content_revision;
ALTER TABLE memories ADD COLUMN auto_title BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE memories ADD COLUMN voice_transcript BOOLEAN NOT NULL DEFAULT FALSE;
UPDATE memories SET voice_transcript=voice, auto_title=translate_caption OR
    (analysis_language<>'' AND (title IN ('Photo','照片') OR alternate_title<>''));

CREATE TABLE memory_attachments (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    owner_name VARCHAR(40) NOT NULL,
    memory_id BIGINT NOT NULL,
    ordinal INTEGER NOT NULL CHECK (ordinal>=0),
    kind VARCHAR(8) NOT NULL CHECK (kind IN ('image','pdf','audio','web')),
    name VARCHAR(240) NOT NULL,
    mime_type VARCHAR(96) NOT NULL,
    digest BYTEA,
    source_url TEXT NOT NULL DEFAULT '',
    is_cover BOOLEAN NOT NULL DEFAULT FALSE,
    analysis_status VARCHAR(12) NOT NULL DEFAULT 'pending' CHECK (analysis_status IN ('pending','ready','failed')),
    analysis_language VARCHAR(2) NOT NULL DEFAULT '',
    analysis_token VARCHAR(36) NOT NULL DEFAULT '',
    analysis_attempts INTEGER NOT NULL DEFAULT 0,
    analysis_due TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    translate_caption BOOLEAN NOT NULL DEFAULT FALSE,
    generated_title VARCHAR(120) NOT NULL DEFAULT '',
    ocr_text TEXT NOT NULL DEFAULT '',
    photo_description TEXT NOT NULL DEFAULT '',
    alternate_language VARCHAR(2) NOT NULL DEFAULT '',
    alternate_title VARCHAR(120) NOT NULL DEFAULT '',
    alternate_description TEXT NOT NULL DEFAULT '',
    UNIQUE (memory_id, ordinal),
    FOREIGN KEY (owner_name, memory_id) REFERENCES memories(owner_name, id) ON DELETE CASCADE,
    FOREIGN KEY (owner_name, digest) REFERENCES image_originals(owner_name, digest),
    CHECK (digest IS NOT NULL OR kind='web'),
    CHECK (NOT is_cover OR kind='image')
);
CREATE INDEX attachment_bytes ON memory_attachments(owner_name, digest);
CREATE INDEX attachment_queue ON memory_attachments(analysis_status, analysis_due, id);

-- Ordinals identify stable text order. A position identifies the containing
-- PDF page, paragraph, audio start (ms) or the image itself.
CREATE TABLE attachment_segments (
    attachment_id BIGINT NOT NULL REFERENCES memory_attachments(id) ON DELETE CASCADE,
    ordinal INTEGER NOT NULL CHECK (ordinal>=0),
    position INTEGER NOT NULL CHECK (position>=0),
    excerpt TEXT NOT NULL,
    PRIMARY KEY (attachment_id, ordinal)
);

INSERT INTO memory_attachments(owner_name,memory_id,ordinal,kind,name,mime_type,digest,is_cover,
    analysis_status,analysis_language,analysis_attempts,analysis_due,translate_caption,
    generated_title,ocr_text,photo_description,alternate_language,alternate_title,alternate_description)
SELECT owner_name,id,0,'image',CASE WHEN image_type='image/png' THEN 'photo.png' ELSE 'photo.jpg' END,
    image_type,image_digest,TRUE,analysis_status,analysis_language,analysis_attempts,
    CASE WHEN analysis_status='pending' THEN CURRENT_TIMESTAMP ELSE NULL END,
    translate_caption,title,ocr_text,photo_description,alternate_language,alternate_title,alternate_description
FROM memories WHERE image_digest IS NOT NULL;

INSERT INTO attachment_segments (attachment_id,ordinal,position,excerpt)
SELECT id,0,1,CONCAT_WS(CHR(10),NULLIF(ocr_text,''),NULLIF(photo_description,''),NULLIF(alternate_description,''))
FROM memory_attachments WHERE ocr_text<>'' OR photo_description<>'' OR alternate_description<>'';
