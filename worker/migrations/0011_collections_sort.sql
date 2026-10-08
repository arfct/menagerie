-- 0011_collections_sort: the order a person's Collections page opens in,
-- when they saved one (plans/11). Null is newest first. A choice not saved
-- lasts only while the page's address carries it.
ALTER TABLE person ADD COLUMN collections_sort TEXT CHECK (collections_sort IS NULL OR collections_sort IN ('added', 'updated', 'name'));
