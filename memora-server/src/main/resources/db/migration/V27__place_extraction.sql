-- Preserve every legacy point while removing the one-place-per-note restriction.
CREATE TABLE place_pins (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    owner_name VARCHAR(40) NOT NULL,
    memory_id BIGINT NOT NULL,
    label VARCHAR(120) NOT NULL,
    latitude DOUBLE PRECISION NOT NULL CHECK (latitude BETWEEN -90 AND 90),
    longitude DOUBLE PRECISION NOT NULL CHECK (longitude BETWEEN -180 AND 180),
    FOREIGN KEY (owner_name,memory_id) REFERENCES memories(owner_name,id) ON DELETE CASCADE,
    UNIQUE(memory_id,label,latitude,longitude)
);
INSERT INTO place_pins(owner_name,memory_id,label,latitude,longitude)
    SELECT owner_name,memory_id,label,latitude,longitude FROM note_places;
DROP TABLE note_places;
CREATE INDEX place_pins_owner ON place_pins(owner_name,memory_id,id);

ALTER TABLE memories ADD COLUMN places_revision BIGINT NOT NULL DEFAULT -1;
CREATE TABLE place_suggestions (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    owner_name VARCHAR(40) NOT NULL,
    memory_id BIGINT NOT NULL,
    source_revision BIGINT NOT NULL,
    label VARCHAR(120) NOT NULL,
    context_text VARCHAR(240) NOT NULL,
    FOREIGN KEY (owner_name,memory_id) REFERENCES memories(owner_name,id) ON DELETE CASCADE,
    UNIQUE(memory_id,source_revision,label,context_text)
);
CREATE INDEX suggested_places_owner ON place_suggestions(owner_name,memory_id,id);
