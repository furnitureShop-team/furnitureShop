import { PrismaClient } from '@prisma/client';
import { scryptSync } from 'node:crypto';

if (process.env.NODE_ENV === 'production') {
  throw new Error('Demo fixtures cannot be populated in production mode!');
}

const prisma = new PrismaClient();
const assetBase = (
  process.env.DEMO_ASSET_BASE_URL ||
  `http://localhost:${process.env.PORT || 3000}/static/demo`
).replace(/\/$/, '');
const id = (name: string): string => `demo-${name}`;
const password = `scrypt:demo-fixtures:${scryptSync('DemoOnly-2026!', 'demo-fixtures', 64).toString('hex')}`;

function fixture<const T extends object>(name: string, data: T) {
  const key = id(name);
  return { where: { id: key }, create: { id: key, ...data }, update: data };
}

try {
  await prisma.$transaction(
    async (db) => {
      await db.user.upsert(
        fixture('user', {
          email: 'buyer@example.test',
          username: 'demo_buyer',
          displayName: 'Demo Customer',
          password,
          phone: '+996000000001',
          role: 'USER',
          userType: 'INDIVIDUAL',
        }),
      );
      await db.user.upsert(
        fixture('company', {
          email: 'company@example.test',
          username: 'demo_company',
          displayName: 'Demo Company',
          password,
          phone: '+996000000002',
          role: 'USER',
          userType: 'COMPANY',
          companyName: 'Demo Furniture Company',
          inn: '00000000000000',
          okpo: '00000000',
        }),
      );

      for (const [name, title, segment, parent] of [
        ['home', 'Home Furniture', 'HOME', null],
        ['sofas', 'Sofas', 'HOME', 'home'],
        ['beds', 'Beds', 'HOME', 'home'],
        ['tables', 'Tables', 'COMMON', null],
        ['office', 'Office Furniture', 'OFFICE', null],
      ] as const) {
        await db.category.upsert(
          fixture(name, {
            name: title,
            slug: id(name),
            segment,
            parentId: parent ? id(parent) : null,
          }),
        );
      }

      const products = [
        [
          'sofa',
          'Warmth Sofa',
          'sofas',
          '32000.00',
          '38000.00',
          8,
          true,
          true,
          true,
        ],
        [
          'bed',
          'Quiet Morning Bed',
          'beds',
          '28000.00',
          null,
          4,
          true,
          false,
          false,
        ],
        [
          'table',
          'Oak Dining Table',
          'tables',
          '12500.00',
          null,
          12,
          false,
          true,
          false,
        ],
        [
          'chair',
          'Workday Office Chair',
          'office',
          '8900.00',
          '9900.00',
          20,
          false,
          false,
          true,
        ],
        [
          'desk',
          'Focus Desk',
          'office',
          '16000.00',
          null,
          0,
          false,
          false,
          false,
        ],
      ] as const;
      for (const [
        name,
        title,
        category,
        price,
        oldPrice,
        stock,
        isNew,
        isHit,
        isSale,
      ] of products) {
        await db.product.upsert(
          fixture(name, {
            name: title,
            slug: id(name),
            categoryId: id(category),
            price,
            oldPrice,
            stock,
            currency: 'KGS',
            isNew,
            isHit,
            isSale,
            description:
              'Demo product for development. Not an offer for sale.',
            characteristics: {
              material: 'Sample material',
              assemblyRequired: true,
            },
          }),
        );
        await db.productImage.upsert(
          fixture(`${name}-image`, {
            productId: id(name),
            url: `${assetBase}/${name}.png`,
            alt: title,
            type: 'IMAGE',
            isMain: true,
            sortOrder: 0,
          }),
        );
      }

      const orders = [
        [
          'order-new',
          'user',
          'NEW',
          'COURIER',
          'CASH_ON_DELIVERY',
          'sofa',
          'Warmth Sofa',
          '32000.00',
          1,
          '500.00',
          '32500.00',
        ],
        [
          'order-delivered',
          'company',
          'DELIVERED',
          'PICKUP',
          'BANK_TRANSFER',
          'chair',
          'Workday Office Chair',
          '8900.00',
          2,
          '0.00',
          '17800.00',
        ],
        [
          'order-guest',
          null,
          'PROCESSING',
          'PICKUP',
          'MBANK',
          'table',
          'Oak Dining Table',
          '12500.00',
          1,
          '0.00',
          '12500.00',
        ],
      ] as const;
      for (const [
        name,
        user,
        status,
        deliveryMethod,
        paymentMethod,
        product,
        productName,
        unitPrice,
        quantity,
        deliveryFee,
        totalAmount,
      ] of orders) {
        await db.order.upsert(
          fixture(name, {
            userId: user ? id(user) : null,
            status,
            deliveryMethod,
            paymentMethod,
            customerName:
              user === 'company' ? 'Demo Company' : 'Demo Customer',
            customerPhone: '+996000000001',
            customerEmail: 'buyer@example.test',
            userType: user === 'company' ? 'COMPANY' : 'INDIVIDUAL',
            companyName:
              user === 'company' ? 'Demo Furniture Company' : null,
            inn: user === 'company' ? '00000000000000' : null,
            okpo: user === 'company' ? '00000000' : null,
            deliveryAddress:
              deliveryMethod === 'COURIER'
                ? '1 Sample Street (do not deliver)'
                : null,
            totalAmount,
            deliveryFee,
            currency: 'KGS',
            comment: 'Test order. Do not process.',
          }),
        );
        await db.orderItem.upsert(
          fixture(`${name}-item`, {
            orderId: id(name),
            productId: id(product),
            productName,
            productSlug: id(product),
            unitPrice,
            quantity,
          }),
        );
      }

      await db.review.upsert(
        fixture('review-published', {
          userId: id('company'),
          productId: id('chair'),
          rating: 5,
          comment: 'A comfortable chair with good back support. Easy to assemble.',
          isPublished: true,
        }),
      );
      await db.review.upsert(
        fixture('review-pending', {
          userId: id('user'),
          productId: id('sofa'),
          rating: 4,
          comment: 'Soft fabric and a lovely neutral color. A good fit for our living room.',
          isPublished: false,
        }),
      );
      await db.banner.upsert(
        fixture('banner-home', {
          title: 'Furniture for a Cozy Home',
          image: `${assetBase}/banner.png`,
          alt: 'A bright living room with contemporary furniture',
          link: '/catalog/demo-sofa',
          isActive: true,
          sortOrder: 0,
          startsAt: null,
          endsAt: '2026-12-31T23:59:59.000Z',
        }),
      );
      await db.banner.upsert(
        fixture('banner-sale', {
          title: 'Special Offers on Furniture',
          image: `${assetBase}/19_wall_tv_console.png`,
          alt: 'Furniture available at special prices',
          link: '/catalog/demo-table',
          isActive: true,
          sortOrder: 1,
          startsAt: null,
          endsAt: '2026-12-31T23:59:59.000Z',
        }),
      );
      await db.banner.upsert(
        fixture('banner-new', {
          title: 'Discover Our New Collection',
          image: `${assetBase}/desk.png`,
          alt: 'New furniture collection for a modern home',
          link: '/catalog/demo-desk',
          isActive: true,
          sortOrder: 2,
          startsAt: null,
          endsAt: '2026-12-31T23:59:59.000Z',
        }),
      );
      await db.banner.upsert(
        fixture('banner-draft', {
          title: 'Upcoming Promotion',
          image: `${assetBase}/banner.png`,
          alt: 'Furniture promotion draft',
          link: null,
          isActive: false,
          sortOrder: 3,
          startsAt: null,
          endsAt: '2026-12-31T23:59:59.000Z',
        }),
      );
    },
    { timeout: 30000 },
  );
  console.log(
    'Fixtures ready: 2 users, 5 categories, 5 products, 5 images, 3 orders, 3 order items, 2 reviews, 2 banners.',
  );
} finally {
  await prisma.$disconnect();
}
