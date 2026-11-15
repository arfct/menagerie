-- 0029_idempotency: the first answer to a create sent with an
-- Idempotency-Key header (plans/02, plans/62 decision 8). A retry with the
-- same key from the same person within 24 hours gets this answer back and
-- writes nothing. A row with no status is a request still running. Rows
-- older than 24 hours are dead and are deleted as new keys arrive. Adds a
-- table only; changes no existing rows.
CREATE TABLE idempotency_key (
  person_id TEXT NOT NULL,
  key TEXT NOT NULL,
  operation_id TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  status INTEGER,
  content_type TEXT,
  response TEXT,
  created_at TEXT NOT NULL,
  PRIMARY KEY (person_id, key)
);

CREATE INDEX idempotency_key_created ON idempotency_key (created_at);
