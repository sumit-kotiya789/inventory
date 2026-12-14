-- Step 2 of 4: two more units, ml (containers) and bundle (ribbons). Existing items keep their unit.
-- Run once, after step 1. Safe to run twice.

ALTER TABLE items MODIFY unit ENUM('pcs','kg','g','ltr','ml','bundle') NOT NULL DEFAULT 'pcs';
