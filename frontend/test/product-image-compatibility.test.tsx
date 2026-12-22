import { cleanup, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { AnchorHTMLAttributes } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { ProductCard } from '@/components/ProductCard';
import { CartItemRow } from '@/components/CartItemRow';
import { ProductDetails } from '@/components/ProductDetails';
import AdminProductImages from '@/widgets/AdminProductImages/AdminProductImages';
import type { Product } from '@/types/product';
import en from '@/messages/en.json';

vi.mock('@/i18n/navigation', () => ({
  Link: (props: AnchorHTMLAttributes<HTMLAnchorElement>) => <a {...props} />,
}));
vi.mock('@/store/useCartStore', () => ({
  useCartStore: (select: (state: unknown) => unknown) =>
    select({
      items: [],
      addToCart: vi.fn().mockResolvedValue({ status: 'added', quantity: 1 }),
      updateQuantity: vi.fn(),
      removeFromCart: vi.fn(),
    }),
}));

afterEach(cleanup);

const image =
  'https://previous-api.example.test/static/uploads/products/legacy.png';
const product = {
  id: 'legacy-product',
  name: 'Legacy product',
  slug: 'legacy-product',
  price: '100',
  stock: 5,
  oldPrice: null,
  isNew: false,
  isHit: false,
  isSale: false,
  characteristics: null,
  images: [
    {
      id: 'image-1',
      url: image,
      alt: 'Legacy image',
      type: 'IMAGE',
      isMain: true,
      sortOrder: 0,
    },
  ],
} as Product;

it.each(['catalog', 'details', 'cart', 'admin preview'])(
  'renders the original product URL in %s without sending it to the optimizer',
  (view) => {
    const content =
      view === 'catalog' ? (
        <ProductCard product={product} />
      ) : view === 'details' ? (
        <ProductDetails product={product} />
      ) : view === 'cart' ? (
        <CartItemRow item={{ ...product, quantity: 1 }} />
      ) : (
        <AdminProductImages
          productId={product.id}
          initialImages={product.images.map((item) => ({
            ...item,
            type: 'IMAGE' as const,
          }))}
        />
      );
    // Use the real Next Image component: a mock would miss rejected origins.
    render(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        {content}
      </NextIntlClientProvider>,
    );
    const rendered = screen
      .getAllByRole('img')
      .find((img) => img.getAttribute('src') === image);
    expect(rendered).toBeDefined();
    expect(rendered?.getAttribute('srcset')).toBeNull();
  },
);
