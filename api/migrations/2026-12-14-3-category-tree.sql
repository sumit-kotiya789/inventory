-- Step 3 of 4: category tree. Each item sits in one leaf category (optional, so older app versions can still add items).
-- Also items.capacity_ml for containers: whole ml, or a range like 500-750.
-- Run once, after step 2. A second run stops at CREATE TABLE ("already exists"), which only means it is done.

CREATE TABLE categories (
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
INSERT INTO categories (id, parent_id, name_en, name_hi, default_unit, sort_order) VALUES
  (1, NULL, 'Mithai Box', 'मिठाई बॉक्स', 'pcs', 10),
  (2, 1, 'Basic Box', 'बेसिक बॉक्स', 'pcs', 10),
  (3, 2, '250g', '250 ग्राम', 'pcs', 10),
  (4, 2, '500g', '500 ग्राम', 'pcs', 20),
  (5, 2, '1kg', '1 किलो', 'pcs', 30),
  (6, 2, '2kg', '2 किलो', 'pcs', 40),
  (7, 2, '4kg', '4 किलो', 'pcs', 50),
  (8, 1, 'Kajukatli Box', 'काजू कतली बॉक्स', 'pcs', 20),
  (9, 8, '1kg', '1 किलो', 'pcs', 10),
  (10, 8, '0.5kg', '0.5 किलो', 'pcs', 20),
  (11, 1, 'HR & LSBT Box', 'HR और LSBT बॉक्स', 'pcs', 30),
  (12, 1, 'File Box', 'फ़ाइल बॉक्स', 'pcs', 40),
  (13, 12, 'Mithai', 'मिठाई', 'pcs', 10),
  (14, 12, 'Dry Fruit', 'ड्राई फ्रूट', 'pcs', 20),
  (15, 12, 'Mix', 'मिक्स', 'pcs', 30),
  (16, 1, 'Fancy Box', 'फ़ैंसी बॉक्स', 'pcs', 50),
  (17, 16, 'Mithai', 'मिठाई', 'pcs', 10),
  (18, 16, 'Dry Fruit', 'ड्राई फ्रूट', 'pcs', 20),
  (19, 16, 'Mix', 'मिक्स', 'pcs', 30),
  (20, NULL, 'Gift Hamper', 'गिफ्ट हैम्पर', 'pcs', 20),
  (21, NULL, 'Gift Wrapping and Decoration', 'गिफ्ट रैपिंग और सजावट', 'pcs', 30),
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
  (42, 32, 'HR Box carry bag', 'HR बॉक्स कैरी बैग', 'pcs', 30),
  (43, NULL, 'Jars', 'जार', 'pcs', 80),
  (44, 43, 'Dry Fruit Jars', 'ड्राई फ्रूट जार', 'pcs', 10),
  (45, 43, 'Cookie Jars', 'कुकी जार', 'pcs', 20),
  (46, NULL, 'Raw Materials', 'कच्चा माल', 'pcs', 90);

ALTER TABLE items
  ADD COLUMN category_id INT UNSIGNED NULL AFTER name,
  ADD COLUMN capacity_ml VARCHAR(15) NULL AFTER size,
  ADD KEY idx_items_category (category_id),
  ADD CONSTRAINT fk_items_category FOREIGN KEY (category_id) REFERENCES categories (id);
