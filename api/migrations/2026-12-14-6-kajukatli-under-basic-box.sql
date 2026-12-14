-- Step 6: Kajukatli boxes are Basic Boxes. "Mithai Box › Kajukatli Box › 1kg / 0.5kg" become
-- "Mithai Box › Basic Box › Kajukatli 1kg / Kajukatli 0.5kg", so the stock list shows them on the Basic Box card.
-- Items keep their category (same ids); only the tree changes. The empty Kajukatli Box is switched off, not deleted.
-- Safe to run again: the second time it finds nothing left to move.

SET @mithai = (SELECT id FROM categories WHERE parent_id IS NULL AND name_en = 'Mithai Box');
SET @basic = (SELECT id FROM categories WHERE parent_id = @mithai AND name_en = 'Basic Box');
SET @kaju = (SELECT id FROM categories WHERE parent_id = @mithai AND name_en = 'Kajukatli Box');

UPDATE categories SET parent_id = @basic, name_en = 'Kajukatli 1kg', name_hi = 'काजू कतली 1 किलो', sort_order = 60
WHERE parent_id = @kaju AND name_en = '1kg';

UPDATE categories SET parent_id = @basic, name_en = 'Kajukatli 0.5kg', name_hi = 'काजू कतली 0.5 किलो', sort_order = 70
WHERE parent_id = @kaju AND name_en = '0.5kg';

UPDATE categories SET is_active = 0 WHERE id = @kaju;
