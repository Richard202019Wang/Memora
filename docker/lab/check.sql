-- EXCEPT ALL also checks duplicate copies. A count alone cannot detect missing content.
DO $$
BEGIN
    IF EXISTS (
        (SELECT owner_name,title,content FROM expected EXCEPT ALL SELECT owner_name,title,content FROM memories)
        UNION ALL
        (SELECT owner_name,title,content FROM memories EXCEPT ALL SELECT owner_name,title,content FROM expected)
    ) THEN RAISE EXCEPTION 'Imported notes differ from the fixtures'; END IF;
    IF (SELECT count(*) FROM expected) <> 640 OR (SELECT count(DISTINCT id) FROM memories) <> 640
       OR (SELECT count(*) FROM writes) <> 640 OR (SELECT count(DISTINCT pod) FROM writes) < 2
       OR (SELECT count(*) FROM text_imports WHERE state='complete' AND saved=20) <> 32
       OR EXISTS (SELECT 1 FROM text_import_items)
    THEN RAISE EXCEPTION 'Unexpected IDs, process participation or unfinished work'; END IF;
END;
$$;
SELECT pod, count(*) AS committed_notes FROM writes GROUP BY pod ORDER BY pod;
SELECT count(*) AS complete_batches, sum(saved) AS saved_notes FROM text_imports;
