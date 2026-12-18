ALTER TABLE "ProductUnit"
  ALTER COLUMN "barcode"
    SET DEFAULT gen_random_uuid()::text;
