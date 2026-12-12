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

CREATE TABLE IF NOT EXISTS items (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  client_uuid CHAR(36) NULL,
  name VARCHAR(120) NOT NULL,
  kind VARCHAR(40) NULL,
  type VARCHAR(40) NULL,
  color VARCHAR(30) NULL,
  size VARCHAR(30) NULL,
  extra TEXT NULL, -- owner-defined categories, JSON {fieldId: value}
  sku VARCHAR(60) NULL,
  unit ENUM('pcs','kg','g','ltr') NOT NULL DEFAULT 'pcs',
  min_qty DECIMAL(12,3) NOT NULL DEFAULT 0,
  cost DECIMAL(10,2) NULL,
  qty DECIMAL(12,3) NOT NULL DEFAULT 0,
  photo VARCHAR(255) NULL,
  thumb VARCHAR(255) NULL,
  active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_items_sku (sku),
  UNIQUE KEY uq_items_client_uuid (client_uuid),
  KEY idx_items_type (type),
  KEY idx_items_color (color),
  KEY idx_items_kind (kind),
  CONSTRAINT chk_items_qty CHECK (qty >= 0)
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
