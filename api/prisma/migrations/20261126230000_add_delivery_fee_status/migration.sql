BEGIN;

CREATE TYPE "DeliveryFeeStatus" AS ENUM (
  'PENDING',
  'CONFIRMED',
  'LEGACY_UNKNOWN'
);

ALTER TABLE "Order"
  ADD COLUMN "deliveryFeeStatus" "DeliveryFeeStatus" NOT NULL
    DEFAULT 'LEGACY_UNKNOWN';

UPDATE "Order"
SET "deliveryFeeStatus" = 'CONFIRMED'
WHERE "deliveryMethod" = 'PICKUP'
   OR "deliveryFee" > 0;

ALTER TABLE "Order"
  ALTER COLUMN "deliveryFeeStatus" SET DEFAULT 'PENDING';

COMMIT;