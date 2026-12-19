-- Admin analytics dashboard settings per user
ALTER TABLE "User" ADD COLUMN "analyticsPreferences" JSONB;

-- Manual income and expenses
CREATE TYPE "FinanceEntryType" AS ENUM ('INCOME', 'EXPENSE');

CREATE TABLE "FinanceEntry" (
    "id" TEXT NOT NULL,
    "type" "FinanceEntryType" NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "description" TEXT NOT NULL,
    "occurredOn" DATE NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FinanceEntry_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "FinanceEntry_amount_positive" CHECK ("amount" > 0)
);

CREATE INDEX "FinanceEntry_occurredOn_idx" ON "FinanceEntry"("occurredOn");
CREATE INDEX "FinanceEntry_type_occurredOn_idx" ON "FinanceEntry"("type", "occurredOn");

ALTER TABLE "FinanceEntry" ADD CONSTRAINT "FinanceEntry_createdById_fkey"
    FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
