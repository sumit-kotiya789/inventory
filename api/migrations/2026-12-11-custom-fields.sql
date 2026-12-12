-- Owner-defined categories (e.g. Flavour, Occasion). Their list is settings "fields"; each item's values go in items.extra as JSON {fieldId: value}.
-- Run once (after 2026-12-11-categories.sql). A second run stops with "Duplicate column name 'extra'", which only means it is already done.

INSERT IGNORE INTO settings (k, v) VALUES ('fields', '[]');

ALTER TABLE items ADD COLUMN extra TEXT NULL AFTER size;
