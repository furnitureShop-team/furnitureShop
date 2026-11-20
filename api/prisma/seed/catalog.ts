import type { Prisma } from '@prisma/client';
import { createFixtureSlugMap } from '../seed-utils.ts';
import { assetBase, fixture, id } from './helpers.ts';

export async function seedCatalog(
  db: Prisma.TransactionClient,
): Promise<Map<string, string>> {
  const categories = [
    ['home', 'Мебель для дома', 'HOME', null],
    ['sofas', 'Диваны', 'HOME', 'home'],
    ['beds', 'Кровати', 'HOME', 'home'],
    ['office', 'Офисная мебель', 'OFFICE', null],
    ['chairs', 'Офисные кресла', 'OFFICE', 'office'],
    ['tables', 'Столы', 'COMMON', null],
    ['sale', 'Распродажа', 'COMMON', null],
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
      'Уютный диван',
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
      'Кровать «Тихое утро»',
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
      'Обеденный стол из дуба',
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
      'Офисное кресло «Рабочий день»',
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
      'Рабочий стол «Фокус»',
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
      'Классический шкаф',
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
      'Двуспальная кровать «Люкс»',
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
      'Диван для кабинета руководителя',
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
        description:
          'Демонстрационный товар для проверки магазина. Не предназначен для продажи.',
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
      alt: 'Видеообзор дивана «Уютный»',
      type: 'VIDEO',
      isMain: false,
      sortOrder: 1,
    }),
  );

  await db.productImage.upsert(
    fixture('sofa-pdf', {
      productId: id('sofa'),
      url: `${assetBase}/sofa-spec.pdf`,
      alt: 'Характеристики дивана «Уютный»',
      type: 'PDF',
      isMain: false,
      sortOrder: 2,
    }),
  );

  return productSlugs;
}