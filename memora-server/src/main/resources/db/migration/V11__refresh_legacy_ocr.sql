-- Refresh machine transcripts from the originals, keeping completed captions and user titles.
UPDATE memories SET analysis_language=CASE WHEN analysis_status='ready' THEN '' ELSE analysis_language END,
    analysis_status='pending', analysis_due=CURRENT_TIMESTAMP, analysis_token='', analysis_attempts=0
WHERE image_type IS NOT NULL AND ocr_text<>'';
