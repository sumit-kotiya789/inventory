-- Step 5: Gift Hamper and Gift Wrapping and Decoration move under one top-level category,
-- "Gift Hamper & Decoration", so the stock list shows them under one filter. Items stay where they are.
-- Safe to run again: it finds the categories by name and changes nothing the second time.

INSERT INTO categories (parent_id, name_en, name_hi, default_unit, sort_order)
SELECT NULL, 'Gift Hamper & Decoration', 'गिफ्ट हैम्पर और सजावट', 'pcs', 20 FROM DUAL
WHERE NOT EXISTS (SELECT 1 FROM categories WHERE parent_id IS NULL AND name_en = 'Gift Hamper & Decoration');

SET @gift = (SELECT id FROM categories WHERE parent_id IS NULL AND name_en = 'Gift Hamper & Decoration');

UPDATE categories SET parent_id = @gift, sort_order = 10
WHERE parent_id IS NULL AND name_en = 'Gift Hamper';

UPDATE categories SET parent_id = @gift, sort_order = 20, name_en = 'Wrapping & Decoration', name_hi = 'रैपिंग और सजावट'
WHERE parent_id IS NULL AND name_en = 'Gift Wrapping and Decoration';
