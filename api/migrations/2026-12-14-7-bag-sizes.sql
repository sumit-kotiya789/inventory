-- Step 7: Bhaji Box and HR Box carry bags come in sizes, like Mithai bags:
-- Bhaji Box carry bag › 250g, 500g, 1kg, 2kg and HR Box carry bag › 500g, 1kg.
-- Items already right in those two categories stay there; move each into its size (admin: edit item › Category).
-- Safe to run again: a size that is already there is skipped.

SET @bags = (SELECT id FROM categories WHERE parent_id IS NULL AND name_en = 'Carry Bags');
SET @bhaji = (SELECT id FROM categories WHERE parent_id = @bags AND name_en = 'Bhaji Box carry bag');
SET @hr = (SELECT id FROM categories WHERE parent_id = @bags AND name_en = 'HR Box carry bag');

INSERT INTO categories (parent_id, name_en, name_hi, default_unit, sort_order) SELECT @bhaji, '250g', '250 ग्राम', 'pcs', 10 FROM DUAL
WHERE @bhaji IS NOT NULL AND NOT EXISTS (SELECT 1 FROM categories WHERE parent_id = @bhaji AND name_en = '250g');
INSERT INTO categories (parent_id, name_en, name_hi, default_unit, sort_order) SELECT @bhaji, '500g', '500 ग्राम', 'pcs', 20 FROM DUAL
WHERE @bhaji IS NOT NULL AND NOT EXISTS (SELECT 1 FROM categories WHERE parent_id = @bhaji AND name_en = '500g');
INSERT INTO categories (parent_id, name_en, name_hi, default_unit, sort_order) SELECT @bhaji, '1kg', '1 किलो', 'pcs', 30 FROM DUAL
WHERE @bhaji IS NOT NULL AND NOT EXISTS (SELECT 1 FROM categories WHERE parent_id = @bhaji AND name_en = '1kg');
INSERT INTO categories (parent_id, name_en, name_hi, default_unit, sort_order) SELECT @bhaji, '2kg', '2 किलो', 'pcs', 40 FROM DUAL
WHERE @bhaji IS NOT NULL AND NOT EXISTS (SELECT 1 FROM categories WHERE parent_id = @bhaji AND name_en = '2kg');

INSERT INTO categories (parent_id, name_en, name_hi, default_unit, sort_order) SELECT @hr, '500g', '500 ग्राम', 'pcs', 10 FROM DUAL
WHERE @hr IS NOT NULL AND NOT EXISTS (SELECT 1 FROM categories WHERE parent_id = @hr AND name_en = '500g');
INSERT INTO categories (parent_id, name_en, name_hi, default_unit, sort_order) SELECT @hr, '1kg', '1 किलो', 'pcs', 20 FROM DUAL
WHERE @hr IS NOT NULL AND NOT EXISTS (SELECT 1 FROM categories WHERE parent_id = @hr AND name_en = '1kg');
