import type { Prisma } from '@prisma/client';
import { publicProductSelect } from './public-product.select.js';
import {
  resolveCatalogText,
  type SupportedLocale,
} from '../common/utils/localized-catalog-text.js';

type PublicProduct = Prisma.ProductGetPayload<{
  select: typeof publicProductSelect;
}>;

export function localizePublicProduct(
  product: PublicProduct,
  locale: SupportedLocale,
) {
  const {
    nameKy,
    nameEn,
    descriptionKy,
    descriptionEn,
    category,
    ...publicFields
  } = product;
  const {
    nameKy: categoryNameKy,
    nameEn: categoryNameEn,
    ...categoryFields
  } = category;

  return {
    ...publicFields,
    name:
      resolveCatalogText(
        locale,
        { ru: product.name, ky: nameKy, en: nameEn },
        product.name,
      ) ?? product.name,
    description: resolveCatalogText(
      locale,
      {
        ru: product.description,
        ky: descriptionKy,
        en: descriptionEn,
      },
      product.description,
    ),
    category: {
      ...categoryFields,
      name:
        resolveCatalogText(
          locale,
          {
            ru: category.name,
            ky: categoryNameKy,
            en: categoryNameEn,
          },
          category.name,
        ) ?? category.name,
    },
  };
}
