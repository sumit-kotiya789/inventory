-- Kind becomes a free-text category managed from the admin panel, and sizes get a managed list.
-- Run once on databases created before 2026-12-11 (phpMyAdmin: select the database, SQL tab, paste, Go).
-- Safe to run twice.

ALTER TABLE items MODIFY kind VARCHAR(40) NULL DEFAULT NULL;

UPDATE items SET kind = CASE kind
  WHEN 'box' THEN 'Box'
  WHEN 'raw_material' THEN 'Raw material'
  WHEN 'finished_sweet' THEN 'Sweet'
  WHEN 'dish' THEN 'Dish'
  WHEN 'hamper' THEN 'Hamper'
  ELSE kind END;

INSERT IGNORE INTO settings (k, v) VALUES
  ('kinds', '["Box","Hamper","Raw material","Sweet","Dish"]'),
  ('sizes', '["250 g","500 g","1 kg","Small","Medium","Large"]');
