-- Existing notes have no reliable record of how their text was captured.
ALTER TABLE memories ADD COLUMN favorite BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE memories ADD COLUMN voice BOOLEAN NOT NULL DEFAULT FALSE;
