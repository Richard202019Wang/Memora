-- A single confirmed pin belongs to a specific note, including an imported note.
CREATE TABLE note_places (
    owner_name VARCHAR(40) NOT NULL,
    memory_id BIGINT PRIMARY KEY,
    label VARCHAR(120) NOT NULL,
    latitude DOUBLE PRECISION NOT NULL CHECK (latitude BETWEEN -90 AND 90),
    longitude DOUBLE PRECISION NOT NULL CHECK (longitude BETWEEN -180 AND 180),
    FOREIGN KEY (owner_name,memory_id) REFERENCES memories(owner_name,id) ON DELETE CASCADE
);
CREATE INDEX note_places_owner ON note_places(owner_name,memory_id DESC);
