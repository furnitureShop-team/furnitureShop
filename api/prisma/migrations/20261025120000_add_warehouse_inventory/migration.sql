-- Add warehouse permissions and unit-level stock tracking without changing
-- existing aggregate stock or product records. Products move to unit tracking
-- on first receipt through the inventory API.
ALTER TYPE "Role" ADD VALUE 'WAREHOUSE';

CREATE TYPE "ProductUnitStatus" AS ENUM ('IN_STOCK', 'RESERVED', 'SOLD', 'WRITTEN_OFF', 'LOST');
CREATE TYPE "StockMovementType" AS ENUM ('OPENING_BALANCE', 'RECEIVED', 'TRANSFERRED', 'RESERVED', 'RELEASED', 'SOLD', 'WRITTEN_OFF', 'LOST');

ALTER TABLE "Product" ADD COLUMN "inventoryManaged" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "Warehouse" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "address" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Warehouse_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ProductUnit" (
    "id" TEXT NOT NULL,
    "barcode" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "warehouseId" TEXT NOT NULL,
    "status" "ProductUnitStatus" NOT NULL DEFAULT 'IN_STOCK',
    "reservedOrderId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ProductUnit_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "StockMovement" (
    "id" TEXT NOT NULL,
    "productUnitId" TEXT NOT NULL,
    "type" "StockMovementType" NOT NULL,
    "actorId" TEXT,
    "orderId" TEXT,
    "fromWarehouseId" TEXT,
    "toWarehouseId" TEXT,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "StockMovement_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Warehouse_code_key" ON "Warehouse"("code");
CREATE INDEX "Warehouse_isActive_name_idx" ON "Warehouse"("isActive", "name");
CREATE UNIQUE INDEX "Warehouse_one_primary_idx" ON "Warehouse"("isPrimary") WHERE "isPrimary" = true;
CREATE UNIQUE INDEX "ProductUnit_barcode_key" ON "ProductUnit"("barcode");
CREATE INDEX "ProductUnit_productId_status_warehouseId_idx" ON "ProductUnit"("productId", "status", "warehouseId");
CREATE INDEX "ProductUnit_reservedOrderId_status_idx" ON "ProductUnit"("reservedOrderId", "status");
CREATE INDEX "StockMovement_productUnitId_createdAt_idx" ON "StockMovement"("productUnitId", "createdAt");
CREATE INDEX "StockMovement_actorId_createdAt_idx" ON "StockMovement"("actorId", "createdAt");
CREATE INDEX "StockMovement_orderId_type_idx" ON "StockMovement"("orderId", "type");
CREATE INDEX "StockMovement_fromWarehouseId_createdAt_idx" ON "StockMovement"("fromWarehouseId", "createdAt");
CREATE INDEX "StockMovement_toWarehouseId_createdAt_idx" ON "StockMovement"("toWarehouseId", "createdAt");

ALTER TABLE "ProductUnit" ADD CONSTRAINT "ProductUnit_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ProductUnit" ADD CONSTRAINT "ProductUnit_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ProductUnit" ADD CONSTRAINT "ProductUnit_reservedOrderId_fkey" FOREIGN KEY ("reservedOrderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_productUnitId_fkey" FOREIGN KEY ("productUnitId") REFERENCES "ProductUnit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_fromWarehouseId_fkey" FOREIGN KEY ("fromWarehouseId") REFERENCES "Warehouse"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_toWarehouseId_fkey" FOREIGN KEY ("toWarehouseId") REFERENCES "Warehouse"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- The primary location lets legacy orders cancelled after a product enters
-- unit tracking restore physical units in a deterministic location.
INSERT INTO "Warehouse" ("id", "code", "name", "isActive", "isPrimary", "createdAt", "updatedAt")
VALUES ('00000000-0000-4000-8000-000000000001', 'MAIN', 'Main warehouse', true, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);
