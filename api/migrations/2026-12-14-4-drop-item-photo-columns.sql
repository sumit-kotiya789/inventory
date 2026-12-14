-- Step 4 of 4: drop the old single-photo columns. Photos now live in item_photos (copied there by step 1).
-- Run AFTER the new API code is uploaded: the old code still reads these columns.
-- The photo files themselves stay; item_photos points at them.

ALTER TABLE items DROP COLUMN photo, DROP COLUMN thumb;
