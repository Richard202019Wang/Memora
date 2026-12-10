ALTER TABLE memories ADD COLUMN alternate_language VARCHAR(2) NOT NULL DEFAULT '';
ALTER TABLE memories ADD COLUMN alternate_title VARCHAR(120) NOT NULL DEFAULT '';
ALTER TABLE memories ADD COLUMN alternate_description TEXT NOT NULL DEFAULT '';
ALTER TABLE memories ADD COLUMN translate_caption BOOLEAN NOT NULL DEFAULT FALSE;

UPDATE memories SET alternate_title=title, translate_caption=TRUE, analysis_status='pending', analysis_attempts=0,
    analysis_due=CURRENT_TIMESTAMP, analysis_token=''
WHERE photo_description<>'' AND image_type IS NOT NULL;
