-- Keep the delivery address intact. Never merge existing notebooks automatically.
ALTER TABLE accounts ADD COLUMN email_key VARCHAR(254);
UPDATE accounts SET email_key = CASE
    WHEN LOWER(email) LIKE '%@gmail.com' OR LOWER(email) LIKE '%@googlemail.com'
    THEN REPLACE(REGEXP_REPLACE(LOWER(email), '[+@].*$', ''), '.', '') || '@gmail.com'
    ELSE LOWER(email) END;
CREATE UNIQUE INDEX accounts_mailbox ON accounts(email_key);
