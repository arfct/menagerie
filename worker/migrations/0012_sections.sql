-- Sections (plans/30): a member belongs to one of its collection's sections;
-- null is the default section, which every collection has. The sections
-- themselves live in the collection's body.
ALTER TABLE relation ADD COLUMN section TEXT;
CREATE INDEX relation_section ON relation(from_id, kind, section, position);
