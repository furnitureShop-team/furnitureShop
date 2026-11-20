import type { Prisma } from '@prisma/client';
import { id } from './helpers.ts';

export async function seedBanners(
  db: Prisma.TransactionClient,
  productSlugs: ReadonlyMap<string, string>,
  assetBase: string,
): Promise<void> {
  const sofaSlug = productSlugs.get(id('sofa'));
  const tableSlug = productSlugs.get(id('table'));
  const bedSlug = productSlugs.get(id('bed'));

  if (!sofaSlug || !tableSlug || !bedSlug) {
    throw new Error('Не найдены slug товаров для демобаннеров.');
  }

  const now = new Date();

  const plusDays = (days: number, hours = 0): Date =>
    new Date(now.getTime() + (days * 24 + hours) * 60 * 60 * 1000);

  const banners = [
    {
      name: 'banner-living',
      title: 'Уютная мебель для дома',
      image: 'banner',
      alt: 'Диван в уютной гостиной',
      link: `/catalog/${sofaSlug}`,
      sortOrder: 0,
      endsAt: plusDays(3, 8),
    },
    {
      name: 'banner-dining',
      title: 'Обеденная зона из натурального дерева',
      image: 'banner2',
      alt: 'Обеденный стол и стулья из дерева',
      link: `/catalog/${tableSlug}`,
      sortOrder: 1,
      endsAt: plusDays(1, 14),
    },
    {
      name: 'banner-bedroom',
      title: 'Спокойная спальня',
      image: 'banner3',
      alt: 'Спальня в тёплом минималистичном стиле',
      link: `/catalog/${bedSlug}`,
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
}
