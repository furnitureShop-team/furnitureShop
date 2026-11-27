export const PRODUCT_PLACEHOLDER =
  'https://images.unsplash.com/photo-1555041469-a586c61ea9bc?q=80&w=600';

interface ImageObject {
  id?: string | null;
  url?: string | null;
  isMain?: boolean | null;
  type?: 'IMAGE' | 'VIDEO' | 'PDF' | null;
  sortOrder?: number | null;
  createdAt?: string | Date | null;
}

export function getProductMainImage(
  product?: { images?: Array<ImageObject | string | null | undefined> } | null,
  fallback = PRODUCT_PLACEHOLDER,
): string {
  const images = product?.images;

  if (!Array.isArray(images) || images.length === 0) {
    return fallback;
  }

  const imageObjects = images
    .filter(
      (item): item is ImageObject =>
        typeof item === 'object' &&
        item !== null &&
        typeof item.url === 'string' &&
        item.url.trim() !== '' &&
        (item.type === undefined ||
          item.type === null ||
          item.type === 'IMAGE'),
    )
    .sort(
      (a, b) =>
        (a.sortOrder ?? 0) - (b.sortOrder ?? 0) ||
        String(a.createdAt ?? '').localeCompare(String(b.createdAt ?? '')) ||
        String(a.id ?? a.url ?? '').localeCompare(String(b.id ?? b.url ?? '')),
    );

  const mainImage = imageObjects.find((image) => image.isMain);
  if (mainImage?.url) {
    return mainImage.url;
  }

  if (imageObjects[0]?.url) {
    return imageObjects[0].url;
  }

  const legacyUrl = images.find(
    (item): item is string => typeof item === 'string' && item.trim() !== '',
  );

  return legacyUrl ?? fallback;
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
