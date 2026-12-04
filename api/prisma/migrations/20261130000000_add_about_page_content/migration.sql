
BEGIN;

CREATE TABLE "AboutPage" (
                           "id" TEXT NOT NULL DEFAULT 'main',
                           "title" JSONB NOT NULL,
                           "description" JSONB NOT NULL,
                           "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
                           "updatedAt" TIMESTAMP(3) NOT NULL,

                           CONSTRAINT "AboutPage_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AboutHighlight" (
                                "id" TEXT NOT NULL,
                                "title" JSONB NOT NULL,
                                "description" JSONB NOT NULL,
                                "sortOrder" INTEGER NOT NULL DEFAULT 0,
                                "pageId" TEXT NOT NULL,
                                "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
                                "updatedAt" TIMESTAMP(3) NOT NULL,

                                CONSTRAINT "AboutHighlight_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "AboutHighlight_pageId_sortOrder_idx"
  ON "AboutHighlight"("pageId", "sortOrder");

ALTER TABLE "AboutHighlight"
  ADD CONSTRAINT "AboutHighlight_pageId_fkey"
    FOREIGN KEY ("pageId")
      REFERENCES "AboutPage"("id")
      ON DELETE CASCADE
      ON UPDATE CASCADE;

-- Initial About page content

INSERT INTO "AboutPage" (
  "id",
  "title",
  "description",
  "createdAt",
  "updatedAt"
)
VALUES (
         'main',
         '{
           "ru": "О магазине мебели",
           "ky": "Биз жөнүндө",
           "en": "About Our Furniture Store"
         }'::jsonb,
         '{
           "ru": "Мы создаем уютную и современную мебель для вашего дома. Высокое качество материалов, продуманная эргономика и эстетика Japandi в каждой детали.",
           "ky": "Биз үйүңүз үчүн ыңгайлуу жана заманбап эмеректерди жаратабыз. Жогорку сапат, ойлонулган эргономика жана ар бир буюмда өзгөчө стил.",
           "en": "We craft cozy and contemporary furniture for your home. High quality materials, thoughtful ergonomics, and Japandi aesthetics in every detail."
         }'::jsonb,
         CURRENT_TIMESTAMP,
         CURRENT_TIMESTAMP
       );

-- Initial About highlights

INSERT INTO "AboutHighlight" (
  "id",
  "title",
  "description",
  "sortOrder",
  "pageId",
  "createdAt",
  "updatedAt"
)
VALUES
  (
    '19000000-0000-4000-8000-000000000001',
    '{
      "ru": "Качество",
      "ky": "Сапат",
      "en": "Quality"
    }'::jsonb,
    '{
      "ru": "Только натуральные и долговечные материалы.",
      "ky": "Узак мөөнөттүү жана табигый материалдар.",
      "en": "Only durable and eco-friendly materials."
    }'::jsonb,
    0,
    'main',
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
  ),
  (
    '19000000-0000-4000-8000-000000000002',
    '{
      "ru": "Дизайн",
      "ky": "Дизайн",
      "en": "Design"
    }'::jsonb,
    '{
      "ru": "Современный минимализм для комфортной жизни.",
      "ky": "Ыңгайлуу жашоо үчүн заманбап минимализм.",
      "en": "Modern minimalism built for everyday comfort."
    }'::jsonb,
    1,
    'main',
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
  ),
  (
    '19000000-0000-4000-8000-000000000003',
    '{
      "ru": "Гарантия",
      "ky": "Кепилдик",
      "en": "Warranty"
    }'::jsonb,
    '{
      "ru": "Полная гарантия и забота о клиентах.",
      "ky": "Кардарларга толук кепилдик жана кам көрүү.",
      "en": "Full warranty coverage and dedicated support."
    }'::jsonb,
    2,
    'main',
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
  );

COMMIT;
