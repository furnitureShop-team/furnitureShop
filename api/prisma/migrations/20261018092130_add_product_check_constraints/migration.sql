-- This is an empty migration.

ALTER TABLE "Product" ADD CONSTRAINT "check_product_stock_non_negative" CHECK ("stock" >= 0);
ALTER TABLE "Product" ADD CONSTRAINT "check_product_price_non_negative" CHECK ("price" >= 0);
ALTER TABLE "Product" ADD CONSTRAINT "check_product_old_price_non_negative" CHECK ("oldPrice" IS NULL OR "oldPrice" >= 0);
ALTER TABLE "Product" ADD CONSTRAINT "check_product_wholesale_price_non_negative" CHECK ("wholesalePrice" IS NULL OR "wholesalePrice" >= 0);