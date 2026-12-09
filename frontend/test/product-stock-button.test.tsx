import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { AnchorHTMLAttributes } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProductCard } from '@/components/ProductCard';
import { ProductDetails } from '@/components/ProductDetails';
import en from '@/messages/en.json';
import ky from '@/messages/ky.json';
import ru from '@/messages/ru.json';
import { useCartStore } from '@/store/useCartStore';
import type { Product } from '@/types/product';

vi.mock('@/i18n/navigation', () => ({
  Link: (props: AnchorHTMLAttributes<HTMLAnchorElement>) => <a {...props} />,
}));

const product: Product = {
  id: 'chair',
  name: 'Chair',
  slug: 'chair',
  description: null,
  price: '100',
  oldPrice: null,
  currency: 'KGS',
  stock: 5,
  characteristics: null,
  isNew: false,
  isHit: false,
  isSale: false,
  categoryId: 'chairs',
  createdAt: '2026-01-01',
  updatedAt: '2026-01-01',
  category: {
    id: 'chairs',
    name: 'Chairs',
    slug: 'chairs',
    image: null,
    segment: 'COMMON',
    parentId: null,
    createdAt: '2026-01-01',
    updatedAt: '2026-01-01',
  },
  images: [],
};

const locales = [
  { locale: 'en', messages: en, label: 'Out of stock' },
  { locale: 'ru', messages: ru, label: 'Нет в наличии' },
  { locale: 'ky', messages: ky, label: 'Кампада жок' },
];

const initialCart = useCartStore.getInitialState();

afterEach(() => {
  cleanup();
  useCartStore.setState(initialCart, true);
  vi.restoreAllMocks();
  vi.useRealTimers();
});

function renderProduct(
  Component: typeof ProductCard,
  stock: number,
  { locale, messages } = locales[0],
) {
  const { rerender } = render(<Component product={{ ...product, stock }} />, {
    wrapper: ({ children }) => (
      <NextIntlClientProvider
        locale={locale}
        messages={messages}
        timeZone="UTC"
      >
        {children}
      </NextIntlClientProvider>
    ),
  });

  return (nextStock: number) =>
    rerender(<Component product={{ ...product, stock: nextStock }} />);
}

function getButton(name: string) {
  return screen.getByRole<HTMLButtonElement>('button', { name });
}

describe.each([
  { name: 'ProductCard', Component: ProductCard, errorRole: 'button' },
  { name: 'ProductDetails', Component: ProductDetails, errorRole: 'alert' },
])('$name', ({ Component, errorRole }) => {
  it.each(locales)(
    'disables adding when stock is exhausted in $locale',
    (copy) => {
      const changeStock = renderProduct(Component, 0, copy);

      expect(getButton(copy.label).disabled).toBe(true);

      act(() =>
        useCartStore.setState({
          items: [{ productId: product.id, quantity: product.stock }],
        }),
      );
      changeStock(product.stock);
      expect(getButton(copy.label).disabled).toBe(true);

      changeStock(product.stock - 1);
      expect(getButton(copy.label).disabled).toBe(true);
    },
  );

  it('enables adding after a cart decrement and disables it when stock drops', async () => {
    await useCartStore.getState().addToCart(product, product.stock);
    const changeStock = renderProduct(Component, product.stock);
    expect(getButton('Out of stock').disabled).toBe(true);

    await act(() =>
      useCartStore.getState().updateQuantity(product.id, product.stock - 1),
    );
    expect(getButton('Add to cart').disabled).toBe(false);
    expect(screen.getByText('In stock · 5 pcs')).toBeTruthy();

    changeStock(product.stock - 1);
    expect(getButton('Out of stock').disabled).toBe(true);
  });

  it('preserves loading and the add error when stock becomes unavailable', async () => {
    vi.useFakeTimers();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { promise, reject } = Promise.withResolvers<void>();
    useCartStore.setState({ addToCart: () => promise });
    const changeStock = renderProduct(Component, product.stock);

    fireEvent.click(getButton('Add to cart'));
    expect(getButton('...').disabled).toBe(true);

    changeStock(0);
    expect(getButton('...').disabled).toBe(true);

    await act(async () => {
      reject(new Error('Add failed'));
    });
    expect(screen.getByRole(errorRole).textContent).toBe(
      'Could not add product to cart',
    );
  });
});
