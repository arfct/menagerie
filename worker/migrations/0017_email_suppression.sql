-- 0017_email_suppression: addresses that asked not to be emailed invites or
-- shares. Those are the emails Menagerie sends that nobody asked for, so each
-- carries an unsubscribe link and the one-click headers (RFC 8058), and
-- Settings has the same switch. Keyed by the address's SHA-256, lowercased,
-- so the table and the links never hold the address itself. Sign-in links,
-- which a person requests, are sent regardless.
CREATE TABLE email_suppression (
  email_hash      TEXT PRIMARY KEY,
  created_at      TEXT NOT NULL
);
