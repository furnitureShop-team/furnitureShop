
BEGIN;

-- Block concurrent changes to product images during migration.
LOCK TABLE "ProductImage"
IN SHARE ROW EXCLUSIVE MODE;

-- Ensure every product with images has exactly one main image.
-- Prefer an existing main image.
-- If there are duplicates, keep the first one by sort order.
WITH ranked_images AS (
  SELECT
    "id",
    ROW_NUMBER() OVER (
      PARTITION BY "productId"
      ORDER BY
        "isMain" DESC,
        "sortOrder" ASC,
        "createdAt" ASC,
        "id" ASC
    ) AS rn
  FROM "ProductImage"
)
UPDATE "ProductImage" AS pi
SET "isMain" = (ri.rn = 1)
  FROM ranked_images AS ri
WHERE pi."id" = ri."id"
  AND pi."isMain" IS DISTINCT FROM (ri.rn = 1);

-- Only one image per product can have isMain = true.
CREATE UNIQUE INDEX "ProductImage_one_main_per_product"
  ON "ProductImage" ("productId")
  WHERE "isMain" = true;

COMMIT;
