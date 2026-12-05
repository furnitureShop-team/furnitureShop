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

const demoPasswordRaw = process.env.DEMO_PASSWORD;

if (!demoPasswordRaw) {
  throw new Error(
    'DEMO_PASSWORD is required to run the seed. Configure it in the environment.',
  );
}

if (demoPasswordRaw.length < 8) {
  throw new Error(
    `DEMO_PASSWORD must be at least 8 characters long (current length: ${demoPasswordRaw.length}).`,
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
