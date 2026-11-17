import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcrypt';
import crypto from 'crypto';
import { createFixtureSlugMap } from './seed-utils.js';

if (process.env.NODE_ENV === 'production') {
  throw new Error('Demo fixtures cannot be populated in production mode!');
}

const prisma = new PrismaClient();

const assetBase = (
  process.env.DEMO_ASSET_BASE_URL ||
  `http://localhost:${process.env.PORT || 3001}/static/demo`
).replace(/\/$/, '');

// Генерация стабильных UUID для связей в базе данных.
const id = (name: string): string => {
  const hash = crypto.createHash('md5').update(`demo-${name}`).digest('hex');

  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-4${hash.slice(13, 16)}-a${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
};

// Проверка пароля демонстрационных пользователей.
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
      'Переменная окружения DEMO_PASSWORD обязательна для запуска сида вне локальной разработки.',
    );
  }
}

if (demoPasswordRaw.length < 8) {
  throw new Error(
    `DEMO_PASSWORD должен быть не менее 8 символов (текущая длина: ${demoPasswordRaw.length}).`,
  );
}

const demoPasswordHash = await bcrypt.hash(demoPasswordRaw, 12);

// Универсальный upsert для демонстрационных записей.
function fixture<const T extends object>(name: string, data: T) {
  const key = id(name);

  return {
    where: { id: key },
    create: { id: key, ...data },
    update: data,
  };
}

try {
  await prisma.$transaction(
    async (db) => {
      await db.user.upsert(
        fixture('user', {
          email: 'buyer@example.test',
          username: 'demo_buyer',
          displayName: 'Demo Customer',
          password: demoPasswordHash,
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
          password: demoPasswordHash,
          phone: '+996000000002',
          role: 'USER',
          userType: 'COMPANY',
          companyName: 'Demo Furniture Company',
          inn: '00000000000000',
          okpo: '00000000',
        }),
      );

      await db.user.upsert(
        fixture('manager', {
          email: 'manager@example.test',
          username: 'demo_manager',
          displayName: 'Demo Manager',
          password: demoPasswordHash,
          phone: '+996000000003',
          role: 'MANAGER',
          userType: 'INDIVIDUAL',
        }),
      );

      await db.user.upsert(
        fixture('warehouse', {
          email: 'warehouse@example.test',
          username: 'demo_warehouse',
          displayName: 'Demo Warehouse Staff',
          password: demoPasswordHash,
          phone: '+996000000005',
          role: 'WAREHOUSE',
          userType: 'INDIVIDUAL',
        }),
      );

      // Slug генерируется из названия и проверяется на уникальность.

      const categories = [
        ['home', 'Home Furniture', 'HOME', null],
        ['sofas', 'Sofas', 'HOME', 'home'],
        ['beds', 'Beds', 'HOME', 'home'],
        ['office', 'Office Furniture', 'OFFICE', null],
        ['chairs', 'Office Chairs', 'OFFICE', 'office'],
        ['tables', 'Tables', 'COMMON', null],
        ['sale', 'On Sale', 'COMMON', null],
      ] as const;

      const existingCategories = await db.category.findMany({
        select: {
          id: true,
          slug: true,
        },
      });

      const categorySlugs = createFixtureSlugMap(
        categories.map(([name, title]) => ({
          id: id(name),
          name: title,
        })),
        existingCategories,
      );

      for (const [name, title, segment, parent] of categories) {
        const slug = categorySlugs.get(id(name))!;

        await db.category.upsert(
          fixture(name, {
            name: title,
            slug,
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
          '02_sofa',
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
          '01_bed',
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
          '14_dining_table_set',
        ],
        [
          'chair',
          'Workday Office Chair',
          'chairs',
          '8900.00',
          '9900.00',
          20,
          false,
          false,
          true,
          '07_office_chair',
        ],
        [
          'desk',
          'Focus Desk',
          'tables',
          '16000.00',
          null,
          0,
          false,
          false,
          false,
          '06_desk',
        ],
        [
          'wardrobe',
          'Classic Wardrobe',
          'home',
          '45000.00',
          null,
          15,
          false,
          false,
          false,
          '03_wardrobe',
        ],
        [
          'luxury-bed',
          'Luxury King Bed',
          'beds',
          '120000.00',
          '150000.00',
          3,
          true,
          true,
          true,
          '16_bed_frame',
        ],
        [
          'office-sofa',
          'Executive Office Sofa',
          'office',
          '55000.00',
          '65000.00',
          6,
          false,
          true,
          true,
          '13_armchair',
        ],
      ] as const;

      const existingProducts = await db.product.findMany({
        select: {
          id: true,
          slug: true,
        },
      });

      const productSlugs = createFixtureSlugMap(
        products.map(([name, title]) => ({
          id: id(name),
          name: title,
        })),
        existingProducts,
      );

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
        imageFile,
      ] of products) {
        const slug = productSlugs.get(id(name))!;

        await db.product.upsert(
          fixture(name, {
            name: title,
            slug,
            categoryId: id(category),
            price,
            oldPrice,
            stock,
            currency: 'KGS',
            isNew,
            isHit,
            isSale,
            description: 'Demo product for development. Not an offer for sale.',
            characteristics: {
              material: 'Sample material',
              assemblyRequired: true,
            },
          }),
        );

        await db.productImage.upsert(
          fixture(`${name}-image`, {
            productId: id(name),
            url: `${assetBase}/${imageFile}.png`,
            alt: title,
            type: 'IMAGE',
            isMain: true,
            sortOrder: 0,
          }),
        );
      }

      await db.productImage.upsert(
        fixture('sofa-video', {
          productId: id('sofa'),
          url: `${assetBase}/sofa.mp4`,
          alt: 'Warmth Sofa — video review',
          type: 'VIDEO',
          isMain: false,
          sortOrder: 1,
        }),
      );

      await db.productImage.upsert(
        fixture('sofa-pdf', {
          productId: id('sofa'),
          url: `${assetBase}/sofa-spec.pdf`,
          alt: 'Warmth Sofa — specification',
          type: 'PDF',
          isMain: false,
          sortOrder: 2,
        }),
      );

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
          'order-processing',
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
          'order-canceled',
          'user',
          'CANCELED',
          'COURIER',
          'ELKART',
          'bed',
          'Quiet Morning Bed',
          '28000.00',
          1,
          '500.00',
          '28500.00',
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
        const productSlug = productSlugs.get(id(product));

        if (!productSlug) {
          throw new Error(
            `Не найден slug демонстрационного товара: ${product}`,
          );
        }

        await db.order.upsert(
          fixture(name, {
            userId: user ? id(user) : null,
            status,
            deliveryMethod,
            paymentMethod,
            customerName:
              user === 'company' ? 'Demo Company' : 'Demo Customer',
            customerPhone:
              user === 'company' ? '+996000000002' : '+996000000001',
            customerEmail:
              user === 'company'
                ? 'company@example.test'
                : 'buyer@example.test',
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
            productSlug,
            unitPrice,
            quantity,
          }),
        );
      }

      const reviews = [
        [
          'user',
          'chair',
          5,
          'A comfortable chair with good back support.',
          true,
        ],
        [
          'company',
          'table',
          4,
          'Good table, but assembly took time.',
          true,
        ],
        [
          'manager',
          'sofa',
          3,
          'Soft sofa, but the color differs from the photo.',
          false,
        ],
      ] as const;

      for (const [
        userId,
        productId,
        rating,
        comment,
        isPublished,
      ] of reviews) {
        await db.review.upsert({
          where: {
            userId_productId: {
              userId: id(userId),
              productId: id(productId),
            },
          },
          update: {
            rating,
            comment,
            isPublished,
          },
          create: {
            userId: id(userId),
            productId: id(productId),
            rating,
            comment,
            isPublished,
          },
        });
      }

      const wishlist = [
        ['user', 'sofa'],
        ['user', 'bed'],
        ['company', 'office-sofa'],
      ] as const;

      for (const [userId, productId] of wishlist) {
        await (db as any).wishlist.upsert({
          where: {
            userId_productId: {
              userId: id(userId),
              productId: id(productId),
            },
          },
          update: {},
          create: {
            userId: id(userId),
            productId: id(productId),
          },
        });
      }

      const now = new Date();

      function plusDays(days: number, hours = 0): Date {
        return new Date(
          now.getTime() + (days * 24 + hours) * 60 * 60 * 1000,
        );
      }

      const banners = [
        {
          name: 'banner-living',
          title: 'Furniture for a Cozy Home',
          image: 'banner',
          alt: 'Cozy living room sofa',
          link: '/catalog/warmth-sofa',
          sortOrder: 0,
          endsAt: plusDays(3, 8),
        },
        {
          name: 'banner-dining',
          title: 'Natural Wood Dining Spaces',
          image: 'banner2',
          alt: 'Warm wooden dining table and chairs',
          link: '/catalog/oak-dining-table',
          sortOrder: 1,
          endsAt: plusDays(1, 14),
        },
        {
          name: 'banner-bedroom',
          title: 'Serene Bedroom Collection',
          image: 'banner3',
          alt: 'Warm minimalist bedroom',
          link: '/catalog/quiet-morning-bed',
          sortOrder: 2,
          endsAt: plusDays(5, 4),
        },
      ] as const;

      for (const item of banners) {
        const bannerId = id(item.name);

        await db.banner.upsert({
          where: {
            id: bannerId,
          },
          create: {
            id: bannerId,
            title: item.title,
            image: `${assetBase}/${item.image}.webp`,
            alt: item.alt,
            link: item.link,
            isActive: true,
            sortOrder: item.sortOrder,
            startsAt: null,
            endsAt: item.endsAt,
          },
          update: {
            title: item.title,
            image: `${assetBase}/${item.image}.webp`,
            alt: item.alt,
            link: item.link,
            isActive: true,
            sortOrder: item.sortOrder,
            startsAt: null,
          },
        });
      }
    },
    {
      timeout: 30000,
    },
  );

  console.log('Seed completed successfully');
} finally {
  await prisma.$disconnect();
}
