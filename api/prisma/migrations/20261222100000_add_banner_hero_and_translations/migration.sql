-- Hero banner placement and optional ky/en translations for banner texts.
CREATE TYPE "BannerPlacement" AS ENUM ('SLIDER', 'HERO');

ALTER TABLE "Banner"
  ADD COLUMN "placement" "BannerPlacement" NOT NULL DEFAULT 'SLIDER',
  ADD COLUMN "titleKy" TEXT,
  ADD COLUMN "titleEn" TEXT,
  ADD COLUMN "subtitle" TEXT,
  ADD COLUMN "subtitleKy" TEXT,
  ADD COLUMN "subtitleEn" TEXT,
  ADD COLUMN "buttonText" TEXT,
  ADD COLUMN "buttonTextKy" TEXT,
  ADD COLUMN "buttonTextEn" TEXT,
  ADD COLUMN "altKy" TEXT,
  ADD COLUMN "altEn" TEXT;

CREATE INDEX "Banner_placement_isActive_sortOrder_idx"
  ON "Banner"("placement", "isActive", "sortOrder");
