import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcrypt';
import { assetBase } from './seed/helpers.ts';
import { seedBanners } from './seed/banners.ts';
import { seedCatalog } from './seed/catalog.ts';
import { seedOrders } from './seed/orders.ts';
import { seedReviews } from './seed/reviews.ts';
import { seedUsers } from './seed/users.ts';
import { seedWishlist } from './seed/wishlist.ts';

if (process.env.NODE_ENV === 'production') {
  throw new Error('Demo fixtures cannot be populated in production mode!');
}

const prisma = new PrismaClient();

let demoPasswordRaw = process.env.DEMO_PASSWORD;

if (!demoPasswordRaw) {
  if (process.env.NODE_ENV === 'development' || !process.env.NODE_ENV) {
    demoPasswordRaw = '12345678';

    console.warn(
      '\x1b[33m%s\x1b[0m',
      'WARNING: DEMO_PASSWORD не задан. Используется дефолтный пароль "12345678" для разработки.',
    );
  } else {
    throw new Error(
      'Переменная окружения DEMO_PASSWORD обязательна для запуска seed вне локальной разработки.',
    );
  }
}

if (demoPasswordRaw.length < 8) {
  throw new Error(
    `DEMO_PASSWORD должен быть не короче 8 символов (текущая длина: ${demoPasswordRaw.length}).`,
  );
}

const demoPasswordHash = await bcrypt.hash(demoPasswordRaw, 12);

try {
  await prisma.$transaction(
    async (db) => {
      await seedUsers(db, demoPasswordHash);

      const productSlugs = await seedCatalog(db);

      await seedOrders(db, productSlugs);
      await seedReviews(db);
      await seedWishlist(db);
      await seedBanners(db, productSlugs, assetBase);
    },
    {
      timeout: 30000,
    },
  );

  console.log('Seed completed successfully');
} finally {
  await prisma.$disconnect();
}
