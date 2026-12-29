-- Customer showcase: which categories customers see, and per item: shown or hidden, featured, price, a line about it.
-- Run once, BEFORE uploading the new API code (phpMyAdmin: select the database, SQL tab, paste, Go).
-- The old code ignores these columns. A second run stops at "Duplicate column name", which only means it is done.

-- Starting sections, found by name. Basic boxes and jars go under "more", not on the front page.
-- Everything else (raw materials, containers, bags...) is not shown. Change it later in the app: Admin > Customer showcase.
INSERT IGNORE INTO settings (k, v)
SELECT 'showcase', CONCAT('{"sections":[', GROUP_CONCAT(CONCAT('{"category_id":', id, ',"place":"', IF(name_en IN ('Basic Box', 'Jars'), 'more', 'front'), '"}')
  ORDER BY FIELD(name_en, 'Fancy Box', 'Gift Hamper', 'HR & LSBT Box', 'File Box', 'Thali Trays', 'Basic Box', 'Jars') SEPARATOR ','), ']}')
FROM categories
WHERE is_active = 1 AND name_en IN ('Fancy Box', 'Gift Hamper', 'HR & LSBT Box', 'File Box', 'Thali Trays', 'Basic Box', 'Jars')
HAVING COUNT(*) > 0;

ALTER TABLE items
  ADD COLUMN showcase TINYINT(1) NOT NULL DEFAULT 1, -- 0 = never shown to customers
  ADD COLUMN featured TINYINT(1) NOT NULL DEFAULT 0, -- 1 = in the big row at the top
  ADD COLUMN price DECIMAL(10,2) NULL,               -- selling price customers see; empty = not shown
  ADD COLUMN about VARCHAR(500) NULL;
