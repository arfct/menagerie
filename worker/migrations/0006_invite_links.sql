-- 0006_invite_links: links that add a person (plans/24, Share). Opening one
-- while signed in gives the opener a named grant at the link's role, so they
-- join the people listed, unlike the collection's general link, which lets
-- anyone holding it look without being listed. One link per collection and
-- role, kept until regenerated.
CREATE TABLE invite_link (
  resource_kind   TEXT NOT NULL,
  resource_id     TEXT NOT NULL,
  role            TEXT NOT NULL CHECK (role IN ('view', 'comment', 'edit')),
  token           TEXT NOT NULL UNIQUE,
  created_by      TEXT NOT NULL,
  created_at      TEXT NOT NULL,
  PRIMARY KEY (resource_kind, resource_id, role)
);
