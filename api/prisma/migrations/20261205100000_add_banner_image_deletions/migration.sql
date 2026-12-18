-- Record deletion intent before touching the filesystem. Keep these records
-- after deletion so delayed or retried writes cannot resurrect a reference.
CREATE TABLE "BannerImageDeletion" (
    "fileKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BannerImageDeletion_pkey" PRIMARY KEY ("fileKey")
);
