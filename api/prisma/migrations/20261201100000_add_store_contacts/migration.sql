CREATE TYPE "StoreContactType" AS ENUM (
  'PHONE',
  'EMAIL',
  'ADDRESS',
  'BUSINESS_HOURS'
);

CREATE TYPE "SocialPlatform" AS ENUM (
  'INSTAGRAM',
  'WHATSAPP',
  'TELEGRAM'
);

CREATE TABLE "StoreContact" (
                              "id" TEXT NOT NULL,
                              "type" "StoreContactType" NOT NULL,
                              "value" TEXT NOT NULL,
                              "sortOrder" INTEGER NOT NULL DEFAULT 0,
                              "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
                              "updatedAt" TIMESTAMP(3) NOT NULL,

                              CONSTRAINT "StoreContact_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "StoreContact_type_sortOrder_idx"
  ON "StoreContact"("type", "sortOrder");

CREATE TABLE "StoreSocialLink" (
                                 "id" TEXT NOT NULL,
                                 "platform" "SocialPlatform" NOT NULL,
                                 "url" TEXT NOT NULL,
                                 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
                                 "updatedAt" TIMESTAMP(3) NOT NULL,

                                 CONSTRAINT "StoreSocialLink_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "StoreSocialLink_platform_key"
  ON "StoreSocialLink"("platform");