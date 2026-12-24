-- A saved address can wait for confirmation. Never substitute (0, 0) or a city center.
ALTER TABLE place_pins ADD COLUMN address VARCHAR(240) NOT NULL DEFAULT '';
ALTER TABLE place_pins ALTER COLUMN latitude DROP NOT NULL;
ALTER TABLE place_pins ALTER COLUMN longitude DROP NOT NULL;
ALTER TABLE place_pins ADD CONSTRAINT place_location_complete CHECK (
    (latitude IS NOT NULL AND longitude IS NOT NULL) OR
    (latitude IS NULL AND longitude IS NULL AND TRIM(address) <> '')
);
