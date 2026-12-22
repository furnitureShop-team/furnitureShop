export function cartProductName(
  product: { name: string; nameKy?: string | null; nameEn?: string | null },
  locale: string,
): string {
  const translation =
    locale === 'ky'
      ? product.nameKy
      : locale === 'en'
        ? product.nameEn
        : product.name;
  return translation?.trim() || product.name.trim() || product.name;
}
