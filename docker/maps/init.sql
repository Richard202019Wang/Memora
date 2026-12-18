CREATE EXTENSION IF NOT EXISTS postgis;
DO $$
BEGIN
    IF to_regclass('public.place_pins') IS NOT NULL THEN
        EXECUTE 'CREATE INDEX IF NOT EXISTS place_pins_geo ON place_pins USING gist
                 ((ST_SetSRID(ST_MakePoint(longitude, latitude),4326)::geography))';
    END IF;
END $$;
