-- Remove barcode support from warehouse inventory units.
-- Internal ProductUnit IDs remain unchanged.

ALTER TABLE "ProductUnit"
DROP COLUMN IF EXISTS "barcode";
