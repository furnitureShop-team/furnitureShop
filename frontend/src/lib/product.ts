export const PRODUCT_PLACEHOLDER =
  'https://images.unsplash.com/photo-1555041469-a586c61ea9bc?q=80&w=600';

interface ImageObject {
  url?: string | null;
  isMain?: boolean | null;
}

export function getProductMainImage(
  product?: { images?: Array<ImageObject | string | null | undefined> } | null,
  fallback = PRODUCT_PLACEHOLDER,
): string {
  if (
    !product ||
    !Array.isArray(product.images) ||
    product.images.length === 0
  ) {
    return fallback;
  }

  const images = product.images;

  for (const item of images) {
    if (typeof item === 'object' && item !== null && item.isMain && item.url) {
      return item.url;
    }
  }

  for (const item of images) {
    if (typeof item === 'string' && item.trim() !== '') {
      return item;
    }
    if (typeof item === 'object' && item !== null && item.url) {
      return item.url;
    }
  }

  return fallback;
}

export function calculateProductDiscount(
  price: number | string | null | undefined,
  oldPrice: number | string | null | undefined,
): {
  hasDiscount: boolean;
  discountPercent: number;
  numPrice: number;
  numOldPrice: number | null;
} {
  const numPrice = Number(price) || 0;
  const numOldPrice = oldPrice ? Number(oldPrice) : null;
  const hasDiscount = Boolean(numOldPrice && numOldPrice > numPrice);
  const discountPercent =
    hasDiscount && numOldPrice
      ? Math.round((1 - numPrice / numOldPrice) * 100)
      : 0;

  return { hasDiscount, discountPercent, numPrice, numOldPrice };
}
