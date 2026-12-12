-- Disposable fixtures. The running Memora database and local sign-in settings are never used.
CREATE TABLE expected (
    owner_name VARCHAR(40) NOT NULL,
    ordinal INTEGER NOT NULL,
    title VARCHAR(120) NOT NULL,
    content VARCHAR(10000) NOT NULL,
    PRIMARY KEY(owner_name, ordinal)
);
INSERT INTO accounts(username,password_hash)
SELECT 'reader-' || n, 'disabled' FROM generate_series(1,32) AS s(n);

INSERT INTO expected(owner_name,ordinal,title,content)
SELECT username, n, 'Chapter ' || n, 'Synthetic note ' || n || ' for ' || username
FROM accounts CROSS JOIN generate_series(0,19) AS s(n);

CREATE TABLE writes (
    memory_id BIGINT PRIMARY KEY,
    pod VARCHAR(80) NOT NULL DEFAULT current_setting('application_name'),
    committed TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);
CREATE FUNCTION record_writer() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO writes(memory_id) VALUES(NEW.id);
    RETURN NEW;
END;
$$;
CREATE TRIGGER track_write AFTER INSERT ON memories FOR EACH ROW EXECUTE FUNCTION record_writer();

INSERT INTO text_imports(owner_name,request_id,fingerprint,total)
SELECT username, gen_random_uuid(), repeat('0',64), 20 FROM accounts;
INSERT INTO text_import_items(import_id,ordinal,title,content)
SELECT t.id, e.ordinal, e.title, e.content
FROM expected e JOIN text_imports t ON t.owner_name=e.owner_name;
