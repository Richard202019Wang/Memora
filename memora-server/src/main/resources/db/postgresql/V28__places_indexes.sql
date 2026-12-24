CREATE INDEX pending_place_extraction ON memories(id DESC, organize_after)
    WHERE places_revision <> content_revision AND analysis_status <> 'pending';

-- PostGIS is optional on existing pgvector-only installations.
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_extension WHERE extname='postgis') THEN
        EXECUTE 'CREATE INDEX IF NOT EXISTS place_pins_geo ON place_pins USING gist
                 ((ST_SetSRID(ST_MakePoint(longitude, latitude),4326)::geography))';
    END IF;
END $$;
