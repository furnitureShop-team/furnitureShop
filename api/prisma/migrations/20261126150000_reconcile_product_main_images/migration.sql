BEGIN;

UPDATE "ProductImage"
SET "isMain" = false
WHERE "isMain" = true
  AND "type" <> 'IMAGE';

WITH ranked_main_images AS (
  SELECT
    "id",
    ROW_NUMBER() OVER (
      PARTITION BY "productId"
      ORDER BY "sortOrder" ASC, "createdAt" ASC, "id" ASC
    ) AS position
FROM "ProductImage"
WHERE "isMain" = true
  AND "type" = 'IMAGE'
  )
UPDATE "ProductImage" AS image
SET "isMain" = false
  FROM ranked_main_images AS ranked
WHERE image."id" = ranked."id"
  AND ranked.position > 1;

WITH products_without_main AS (
  SELECT DISTINCT ON (image."productId")
  image."id"
FROM "ProductImage" AS image
WHERE image."type" = 'IMAGE'
  AND NOT EXISTS (
  SELECT 1
  FROM "ProductImage" AS current_main
  WHERE current_main."productId" = image."productId"
  AND current_main."isMain" = true
  )
ORDER BY
  image."productId",
  image."sortOrder" ASC,
  image."createdAt" ASC,
  image."id" ASC
  )
UPDATE "ProductImage" AS image
SET "isMain" = true
  FROM products_without_main AS selected
WHERE image."id" = selected."id";

CREATE UNIQUE INDEX "ProductImage_one_main_per_product_idx"
  ON "ProductImage"("productId")
  WHERE "isMain" = true;

COMMIT;