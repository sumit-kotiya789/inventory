-- Box Stock schema. MySQL 8 / MariaDB 10.4+, utf8mb4, InnoDB.
-- Safe to re-run: every statement is IF NOT EXISTS / INSERT IGNORE.

SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS users (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(80) NOT NULL,
  phone VARCHAR(16) NOT NULL,
  pin_hash VARCHAR(255) NOT NULL,
  role ENUM('owner','manager','staff') NOT NULL DEFAULT 'staff',
  active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_users_phone (phone)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS locations (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(80) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO locations (id, name) VALUES (1, 'Main Shop');

-- Category tree. An item sits in one leaf category.
CREATE TABLE IF NOT EXISTS categories (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  parent_id INT UNSIGNED NULL,
  name_en VARCHAR(60) NOT NULL,
  name_hi VARCHAR(60) NULL,
  default_unit ENUM('pcs','kg','g','ltr','ml','bundle') NOT NULL DEFAULT 'pcs', -- new items here start with this unit
  sort_order INT NOT NULL DEFAULT 0,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  KEY idx_categories_parent (parent_id, sort_order),
  CONSTRAINT fk_categories_parent FOREIGN KEY (parent_id) REFERENCES categories (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- HR & LSBT Box is a leaf: each HR/LSBT combination is its own item there (list to come from the owner).
-- Raw Materials is a leaf too: each item sets its own unit.
INSERT IGNORE INTO categories (id, parent_id, name_en, name_hi, default_unit, sort_order) VALUES
  (1, NULL, 'Mithai Box', 'मिठाई बॉक्स', 'pcs', 10),
  (2, 1, 'Basic Box', 'बेसिक बॉक्स', 'pcs', 10),
  (3, 2, '250g', '250 ग्राम', 'pcs', 10),
  (4, 2, '500g', '500 ग्राम', 'pcs', 20),
  (5, 2, '1kg', '1 किलो', 'pcs', 30),
  (6, 2, '2kg', '2 किलो', 'pcs', 40),
  (7, 2, '4kg', '4 किलो', 'pcs', 50),
  (9, 2, 'Kajukatli 1kg', 'काजू कतली 1 किलो', 'pcs', 60),
  (10, 2, 'Kajukatli 0.5kg', 'काजू कतली 0.5 किलो', 'pcs', 70),
  (11, 1, 'HR & LSBT Box', 'HR और LSBT बॉक्स', 'pcs', 30),
  (12, 1, 'File Box', 'फ़ाइल बॉक्स', 'pcs', 40),
  (13, 12, 'Mithai', 'मिठाई', 'pcs', 10),
  (14, 12, 'Dry Fruit', 'ड्राई फ्रूट', 'pcs', 20),
  (15, 12, 'Mix', 'मिक्स', 'pcs', 30),
  (16, 1, 'Fancy Box', 'फ़ैंसी बॉक्स', 'pcs', 50),
  (17, 16, 'Mithai', 'मिठाई', 'pcs', 10),
  (18, 16, 'Dry Fruit', 'ड्राई फ्रूट', 'pcs', 20),
  (19, 16, 'Mix', 'मिक्स', 'pcs', 30),
  (47, NULL, 'Gift Hamper & Decoration', 'गिफ्ट हैम्पर और सजावट', 'pcs', 20),
  (20, 47, 'Gift Hamper', 'गिफ्ट हैम्पर', 'pcs', 10),
  (21, 47, 'Wrapping & Decoration', 'रैपिंग और सजावट', 'pcs', 20),
  (22, NULL, 'Containers', 'कंटेनर', 'pcs', 40),
  (23, 22, 'Rasmalai / Liquid Containers', 'रसमलाई / लिक्विड कंटेनर', 'pcs', 10),
  (24, 23, 'Small (cup)', 'छोटा (कप)', 'pcs', 10),
  (25, 23, 'Rect', 'आयताकार', 'pcs', 20),
  (26, 23, 'CC', 'CC', 'pcs', 30),
  (27, NULL, 'Ribbons', 'रिबन', 'bundle', 50),
  (28, NULL, 'Thali Trays', 'थाली ट्रे', 'pcs', 60),
  (29, 28, '3-wali', '3 वाली', 'pcs', 10),
  (30, 28, '5-wali', '5 वाली', 'pcs', 20),
  (31, 28, '8-wali', '8 वाली', 'pcs', 30),
  (32, NULL, 'Carry Bags', 'कैरी बैग', 'pcs', 70),
  (33, 32, 'Mithai bags', 'मिठाई बैग', 'pcs', 10),
  (34, 33, '250g', '250 ग्राम', 'pcs', 10),
  (35, 33, '500g', '500 ग्राम', 'pcs', 20),
  (36, 33, '1kg', '1 किलो', 'pcs', 30),
  (37, 33, '2kg', '2 किलो', 'pcs', 40),
  (38, 33, '5kg', '5 किलो', 'pcs', 50),
  (39, 33, 'Kajukatli 1kg', 'काजू कतली 1 किलो', 'pcs', 60),
  (40, 33, 'Kajukatli 0.5kg', 'काजू कतली 0.5 किलो', 'pcs', 70),
  (41, 32, 'Bhaji Box carry bag', 'भाजी बॉक्स कैरी बैग', 'pcs', 20),
  (48, 41, '250g', '250 ग्राम', 'pcs', 10),
  (49, 41, '500g', '500 ग्राम', 'pcs', 20),
  (50, 41, '1kg', '1 किलो', 'pcs', 30),
  (51, 41, '2kg', '2 किलो', 'pcs', 40),
  (42, 32, 'HR Box carry bag', 'HR बॉक्स कैरी बैग', 'pcs', 30),
  (52, 42, '500g', '500 ग्राम', 'pcs', 10),
  (53, 42, '1kg', '1 किलो', 'pcs', 20),
  (43, NULL, 'Jars', 'जार', 'pcs', 80),
  (44, 43, 'Dry Fruit Jars', 'ड्राई फ्रूट जार', 'pcs', 10),
  (45, 43, 'Cookie Jars', 'कुकी जार', 'pcs', 20),
  (46, NULL, 'Raw Materials', 'कच्चा माल', 'pcs', 90);

CREATE TABLE IF NOT EXISTS items (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  client_uuid CHAR(36) NULL,
  name VARCHAR(120) NOT NULL,
  category_id INT UNSIGNED NULL,
  kind VARCHAR(40) NULL,
  type VARCHAR(40) NULL,
  color VARCHAR(30) NULL,
  size VARCHAR(30) NULL,
  capacity_ml VARCHAR(15) NULL, -- containers: whole ml, or a range like 500-750
  extra TEXT NULL, -- owner-defined categories, JSON {fieldId: value}
  sku VARCHAR(60) NULL,
  unit ENUM('pcs','kg','g','ltr','ml','bundle') NOT NULL DEFAULT 'pcs',
  min_qty DECIMAL(12,3) NOT NULL DEFAULT 0,
  cost DECIMAL(10,2) NULL,
  qty DECIMAL(12,3) NOT NULL DEFAULT 0,
  active TINYINT(1) NOT NULL DEFAULT 1,
  showcase TINYINT(1) NOT NULL DEFAULT 1, -- 0 = never shown to customers
  featured TINYINT(1) NOT NULL DEFAULT 0, -- 1 = in the big row at the top of the showcase
  price DECIMAL(10,2) NULL, -- selling price customers see; empty = not shown
  about VARCHAR(500) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_items_sku (sku),
  UNIQUE KEY uq_items_client_uuid (client_uuid),
  KEY idx_items_type (type),
  KEY idx_items_color (color),
  KEY idx_items_kind (kind),
  KEY idx_items_category (category_id),
  CONSTRAINT fk_items_category FOREIGN KEY (category_id) REFERENCES categories (id),
  CONSTRAINT chk_items_qty CHECK (qty >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Up to 7 photos per item (the API checks the count). Exactly one primary once an item has photos:
-- the unique key on primary_item allows at most one, and the API promotes the next photo when the primary is deleted.
CREATE TABLE IF NOT EXISTS item_photos (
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

CREATE TABLE IF NOT EXISTS item_prices (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  item_id INT UNSIGNED NOT NULL,
  price DECIMAL(10,2) NOT NULL,
  from_date DATE NOT NULL,
  KEY idx_prices_item_date (item_id, from_date),
  CONSTRAINT fk_prices_item FOREIGN KEY (item_id) REFERENCES items (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Source of truth for stock. items.qty is a cache kept in step inside the same transaction.
-- created_at = when it happened (client time for offline entries, clamped by the API);
-- recorded_at = when the server received it.
CREATE TABLE IF NOT EXISTS stock_movements (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  client_uuid CHAR(36) NOT NULL,
  item_id INT UNSIGNED NOT NULL,
  location_id INT UNSIGNED NOT NULL DEFAULT 1,
  qty_delta DECIMAL(12,3) NOT NULL,
  reason ENUM('purchase','sale','damage','gift','return','adjust','opening') NOT NULL,
  note VARCHAR(255) NULL,
  user_id INT UNSIGNED NOT NULL,
  ref_type VARCHAR(30) NULL,
  ref_id BIGINT UNSIGNED NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  recorded_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_mov_client_uuid (client_uuid),
  KEY idx_mov_item_time (item_id, created_at),
  KEY idx_mov_user_time (user_id, created_at),
  KEY idx_mov_time (created_at),
  CONSTRAINT fk_mov_item FOREIGN KEY (item_id) REFERENCES items (id),
  CONSTRAINT fk_mov_user FOREIGN KEY (user_id) REFERENCES users (id),
  CONSTRAINT fk_mov_location FOREIGN KEY (location_id) REFERENCES locations (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS login_attempts (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  phone VARCHAR(16) NOT NULL,
  ip VARCHAR(45) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_attempts_lookup (phone, ip, created_at),
  KEY idx_attempts_time (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Small key/value store for editable lists (types, colors). Values are JSON arrays.
CREATE TABLE IF NOT EXISTS settings (
  k VARCHAR(50) PRIMARY KEY,
  v TEXT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO settings (k, v) VALUES
  ('types', '["Window","Square","Drawer","Round","Hamper"]'),
  ('colors', '["Gold","Red","Orange","Pink","Maroon","Silver","Green"]'),
  ('kinds', '["Box","Hamper","Raw material","Sweet","Dish"]'),
  ('sizes', '["250 g","500 g","1 kg","Small","Medium","Large"]'),
  ('fields', '[]');

-- Customer showcase: starting sections, found by name (see migrations/2026-12-26-1-showcase.sql). Changed later in the app.
INSERT IGNORE INTO settings (k, v)
SELECT 'showcase', CONCAT('{"sections":[', GROUP_CONCAT(CONCAT('{"category_id":', id, ',"place":"', IF(name_en IN ('Basic Box', 'Jars'), 'more', 'front'), '"}')
  ORDER BY FIELD(name_en, 'Fancy Box', 'Gift Hamper', 'HR & LSBT Box', 'File Box', 'Thali Trays', 'Basic Box', 'Jars') SEPARATOR ','), ']}')
FROM categories
WHERE is_active = 1 AND name_en IN ('Fancy Box', 'Gift Hamper', 'HR & LSBT Box', 'File Box', 'Thali Trays', 'Basic Box', 'Jars')
HAVING COUNT(*) > 0;
