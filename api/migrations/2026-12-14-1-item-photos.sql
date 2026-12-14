-- Step 1 of 4: up to 7 photos per item. Copies each item's current photo in as its primary photo.
-- Run once, before uploading the new API code (phpMyAdmin: select the database, SQL tab, paste, Go).
-- A second run stops at CREATE TABLE ("already exists"), which only means it is done.

CREATE TABLE item_photos (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  item_id INT UNSIGNED NOT NULL,
  client_uuid CHAR(36) NULL, -- offline uploads: a resend returns the photo saved the first time
  file_path VARCHAR(255) NOT NULL,
  thumb_path VARCHAR(255) NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  is_primary TINYINT(1) NOT NULL DEFAULT 0,
  primary_item INT UNSIGNED AS (IF(is_primary = 1, item_id, NULL)) STORED, -- unique below: at most one primary per item
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_photos_client_uuid (client_uuid),
  UNIQUE KEY uq_photos_one_primary (primary_item),
  KEY idx_photos_item (item_id, sort_order),
  CONSTRAINT fk_photos_item FOREIGN KEY (item_id) REFERENCES items (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO item_photos (item_id, file_path, thumb_path, sort_order, is_primary)
SELECT id, photo, thumb, 0, 1 FROM items WHERE photo IS NOT NULL AND thumb IS NOT NULL;
