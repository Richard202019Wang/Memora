-- User choices survive content changes. Derived results are valid for exactly one revision.
ALTER TABLE memories ADD COLUMN chosen_purpose VARCHAR(48);
ALTER TABLE memories ADD COLUMN purpose_revision BIGINT NOT NULL DEFAULT 0;
ALTER TABLE memories ADD COLUMN suggested_purpose VARCHAR(48);
ALTER TABLE memories ADD COLUMN organized_revision BIGINT NOT NULL DEFAULT -1;
ALTER TABLE memories ADD COLUMN organize_after TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP NOT NULL;
CREATE INDEX memory_purposes ON memories(owner_name, chosen_purpose);

CREATE TABLE note_reminders (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    owner_name VARCHAR(40) NOT NULL,
    memory_id BIGINT NOT NULL,
    event_at TIMESTAMP WITH TIME ZONE,
    evidence VARCHAR(120) NOT NULL DEFAULT '',
    source_revision BIGINT,
    due_at TIMESTAMP WITH TIME ZONE NOT NULL,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    revision BIGINT NOT NULL DEFAULT 0,
    FOREIGN KEY (owner_name, memory_id) REFERENCES memories(owner_name, id) ON DELETE CASCADE,
    UNIQUE (memory_id, event_at),
    CHECK ((event_at IS NULL) = (source_revision IS NULL))
);
CREATE INDEX reminder_agenda ON note_reminders(owner_name, enabled, due_at, id);
