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
import { cartApi, type ServerCartItem } from '@/lib/cartApi';
import en from '@/messages/en.json';
import ky from '@/messages/ky.json';
import ru from '@/messages/ru.json';
import { useCartStore, type AddToCartResult } from '@/store/useCartStore';
import type { Product } from '@/types/product';

vi.mock('@/i18n/navigation', () => ({
  Link: (props: AnchorHTMLAttributes<HTMLAnchorElement>) => <a {...props} />,
}));

vi.mock('@/lib/cartApi');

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
  vi.resetAllMocks();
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

function expectRemaining(count: number, { messages } = locales[0]) {
  const label = messages.ProductDetails.inStock.replace(
    '{count}',
    String(count),
  );
  expect(screen.getByText(label, { selector: 'p' })).toBeTruthy();
}

function expectSoldOut({ label } = locales[0]) {
  expect(screen.getByText(label, { selector: 'p' })).toBeTruthy();
  expect(getButton(label).disabled).toBe(true);
}

function serverItem(quantity: number): ServerCartItem {
  return { productId: product.id, product, quantity };
}

it('does not announce success for a blocked add during account initialization (F-56)', async () => {
  const initial = Promise.withResolvers<{ items: ServerCartItem[] }>();
  vi.mocked(cartApi.get).mockReturnValueOnce(initial.promise);
  const initialization = useCartStore.getState().setMode('authed');
  renderProduct(ProductDetails, product.stock);

  await act(async () => fireEvent.click(getButton('Add to cart')));
  expect(useCartStore.getState().items).toEqual([]);
  expect(cartApi.add).not.toHaveBeenCalled();
  expect(
    screen.queryByText(en.ProductDetails.addedToCart.replace('{count}', '1')),
  ).toBeNull();
  expect(screen.getByRole('alert').textContent).toBe(en.Product.cartNotReady);

  await act(async () => {
    initial.resolve({ items: [] });
    await initialization;
  });
  expect(cartApi.add).not.toHaveBeenCalled();
  vi.mocked(cartApi.add).mockResolvedValueOnce(serverItem(1));
  await act(async () => fireEvent.click(getButton('Add to cart')));
  expect(useCartStore.getState().items).toEqual([
    { productId: product.id, quantity: 1 },
  ]);
  expect(
    screen.getByText(en.ProductDetails.addedToCart.replace('{count}', '1')),
  ).toBeTruthy();
});

it('announces the actual server-confirmed addition in product details', async () => {
  vi.mocked(cartApi.get).mockResolvedValueOnce({ items: [] });
  await useCartStore.getState().setMode('authed');
  renderProduct(ProductDetails, product.stock);
  fireEvent.click(
    getButton(en.ProductDetails.increase.replace('{name}', product.name)),
  );
  fireEvent.click(
    getButton(en.ProductDetails.increase.replace('{name}', product.name)),
  );
  vi.mocked(cartApi.add).mockResolvedValueOnce(serverItem(2));
  await act(async () => fireEvent.click(getButton('Add to cart')));
  expect(cartApi.add).toHaveBeenCalledWith(product.id, 3);
  expect(useCartStore.getState().items).toEqual([
    { productId: product.id, quantity: 2 },
  ]);
  expect(
    screen.getByText(en.ProductDetails.addedToCart.replace('{count}', '2')),
  ).toBeTruthy();
  expect(
    screen.queryByText(en.ProductDetails.addedToCart.replace('{count}', '3')),
  ).toBeNull();
});

describe.each([
  { name: 'ProductCard', Component: ProductCard, errorRole: 'button' },
  { name: 'ProductDetails', Component: ProductDetails, errorRole: 'alert' },
])('$name', ({ Component, errorRole }) => {
  it.each(locales)(
    'explains when the cart is not ready in $locale and allows a retry',
    async (copy) => {
      const hydrated = vi
        .spyOn(useCartStore.persist, 'hasHydrated')
        .mockReturnValue(false);
      renderProduct(Component, product.stock, copy);
      await act(async () =>
        fireEvent.click(getButton(copy.messages.Product.addToCart)),
      );
      expect(useCartStore.getState().items).toEqual([]);
      const error =
        errorRole === 'button'
          ? getButton(copy.messages.Product.cartNotReady)
          : screen.getByRole('alert');
      expect(error.textContent).toBe(copy.messages.Product.cartNotReady);
      hydrated.mockReturnValue(true);
      await act(async () =>
        fireEvent.click(
          errorRole === 'button'
            ? error
            : getButton(copy.messages.Product.addToCart),
        ),
      );
      expect(useCartStore.getState().items).toEqual([
        { productId: product.id, quantity: 1 },
      ]);
      expect(screen.queryByText(copy.messages.Product.cartNotReady)).toBeNull();
    },
  );

  it('reports an unchanged server quantity as an error and recovers for retry', async () => {
    vi.mocked(cartApi.get).mockResolvedValueOnce({ items: [serverItem(1)] });
    await useCartStore.getState().setMode('authed');
    renderProduct(Component, product.stock);
    vi.mocked(cartApi.add).mockResolvedValueOnce(serverItem(1));
    await act(async () => fireEvent.click(getButton('Add to cart')));
    expect(useCartStore.getState().items).toEqual([
      { productId: product.id, quantity: 1 },
    ]);
    expect(
      screen.queryByText(en.ProductDetails.addedToCart.replace('{count}', '1')),
    ).toBeNull();
    const error =
      errorRole === 'button'
        ? getButton(en.ProductCard.addToCartError)
        : screen.getByRole('alert');
    expect(error.textContent).toBe(en.ProductCard.addToCartError);
    vi.mocked(cartApi.add).mockResolvedValueOnce(serverItem(2));
    await act(async () =>
      fireEvent.click(
        errorRole === 'button' ? error : getButton('Add to cart'),
      ),
    );
    expect(useCartStore.getState().items).toEqual([
      { productId: product.id, quantity: 2 },
    ]);
    expect(screen.queryByText(en.ProductCard.addToCartError)).toBeNull();
  });

  it('rolls back an API add failure and allows another click', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(cartApi.get).mockResolvedValueOnce({ items: [] });
    await useCartStore.getState().setMode('authed');
    renderProduct(Component, product.stock);
    vi.mocked(cartApi.add).mockRejectedValueOnce(new Error('Add failed'));
    await act(async () => fireEvent.click(getButton('Add to cart')));
    expect(useCartStore.getState().items).toEqual([]);
    const error =
      errorRole === 'button'
        ? getButton(en.ProductCard.addToCartError)
        : screen.getByRole('alert');
    expect(error.textContent).toBe(en.ProductCard.addToCartError);
    expect(
      screen.queryByText(en.ProductDetails.addedToCart.replace('{count}', '1')),
    ).toBeNull();
    vi.mocked(cartApi.add).mockResolvedValueOnce(serverItem(1));
    await act(async () =>
      fireEvent.click(
        errorRole === 'button' ? error : getButton('Add to cart'),
      ),
    );
    expect(useCartStore.getState().items).toEqual([
      { productId: product.id, quantity: 1 },
    ]);
    expect(screen.queryByText(en.ProductCard.addToCartError)).toBeNull();
  });

  it.each(locales)(
    'localizes the remaining stock and disables adding at zero in $locale',
    (copy) => {
      const changeStock = renderProduct(Component, 0, copy);

      expectSoldOut(copy);

      act(() =>
        useCartStore.setState({
          items: [{ productId: product.id, quantity: product.stock }],
        }),
      );
      changeStock(product.stock + 1);
      expectRemaining(1, copy);
      expect(getButton(copy.messages.Product.addToCart).disabled).toBe(false);

      changeStock(product.stock);
      expectSoldOut(copy);

      changeStock(product.stock - 1);
      expectSoldOut(copy);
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
    expectRemaining(1);

    changeStock(product.stock - 1);
    expect(getButton('Out of stock').disabled).toBe(true);
  });

  it('updates guest stock immediately as items are added and removed', async () => {
    renderProduct(Component, product.stock);
    expectRemaining(5);

    await act(async () => {
      fireEvent.click(getButton('Add to cart'));
    });
    expectRemaining(4);

    await act(() => useCartStore.getState().addToCart(product, 3));
    expectRemaining(1);

    await act(async () => {
      fireEvent.click(getButton('Add to cart'));
    });
    expectSoldOut();

    await act(() => useCartStore.getState().updateQuantity(product.id, 4));
    expectRemaining(1);
    expect(getButton('Add to cart').disabled).toBe(false);

    await act(() => useCartStore.getState().removeFromCart(product.id));
    expectRemaining(5);
    for (const method of Object.values(cartApi)) {
      expect(method).not.toHaveBeenCalled();
    }
  });

  it('updates authenticated stock before the API responds and rolls back a failed update', async () => {
    vi.mocked(cartApi.get).mockResolvedValueOnce({ items: [] });
    await useCartStore.getState().setMode('authed');
    expect(cartApi.get).toHaveBeenCalledOnce();

    renderProduct(Component, product.stock);
    expectRemaining(5);

    const firstAdd = Promise.withResolvers<ServerCartItem>();
    vi.mocked(cartApi.add).mockReturnValueOnce(firstAdd.promise);
    fireEvent.click(getButton('Add to cart'));
    expect(cartApi.add).toHaveBeenCalledWith(product.id, 1);
    expectRemaining(4);
    expect(getButton('...').disabled).toBe(true);

    await act(async () => firstAdd.resolve(serverItem(1)));

    vi.mocked(cartApi.add).mockResolvedValueOnce(serverItem(4));
    await act(() => useCartStore.getState().addToCart(product, 3));
    expectRemaining(1);

    vi.mocked(cartApi.add).mockResolvedValueOnce(serverItem(5));
    await act(async () => {
      fireEvent.click(getButton('Add to cart'));
    });
    expectSoldOut();

    const decrement = Promise.withResolvers<ServerCartItem>();
    vi.mocked(cartApi.update).mockReturnValueOnce(decrement.promise);
    act(() => {
      void useCartStore.getState().updateQuantity(product.id, 4);
    });
    expect(cartApi.update).toHaveBeenCalledWith(product.id, 4);
    expectRemaining(1);
    expect(getButton('Add to cart').disabled).toBe(false);

    await act(async () => decrement.resolve(serverItem(3)));
    expectRemaining(2);

    const failedDecrement = Promise.withResolvers<ServerCartItem>();
    vi.mocked(cartApi.update).mockReturnValueOnce(failedDecrement.promise);
    act(() => {
      void useCartStore.getState().updateQuantity(product.id, 2);
    });
    expectRemaining(3);

    await act(async () => failedDecrement.reject(new Error('Update failed')));
    expectRemaining(2);

    vi.mocked(cartApi.remove).mockResolvedValueOnce(undefined);
    await act(() => useCartStore.getState().removeFromCart(product.id));
    expect(cartApi.remove).toHaveBeenCalledWith(product.id);
    expectRemaining(5);
  });

  it('preserves loading and the add error when stock becomes unavailable', async () => {
    vi.useFakeTimers();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { promise, reject } = Promise.withResolvers<AddToCartResult>();
    useCartStore.setState({ addToCart: () => promise });
    const changeStock = renderProduct(Component, product.stock);

    fireEvent.click(getButton('Add to cart'));
    expect(getButton('...').disabled).toBe(true);

    changeStock(0);
    expect(getButton('...').disabled).toBe(true);

    await act(async () => {
      reject(new Error('Add failed'));
    });
    const error =
      errorRole === 'button'
        ? screen.getByRole('button', {
            name: 'Could not add product to cart',
          })
        : screen.getByRole('alert');
    expect(error.textContent).toBe('Could not add product to cart');
  });
});

it('limits the details quantity picker to the live remaining stock', async () => {
  renderProduct(ProductDetails, product.stock);
  const increase = getButton(
    en.ProductDetails.increase.replace('{name}', product.name),
  );
  const decrease = getButton(
    en.ProductDetails.decrease.replace('{name}', product.name),
  );
  const selectedQuantity = screen.getByLabelText(en.ProductDetails.quantity);

  expect(decrease.disabled).toBe(true);
  fireEvent.click(increase);
  fireEvent.click(increase);
  expect(selectedQuantity.textContent).toBe('3');

  await act(() => useCartStore.getState().addToCart(product, 3));
  expectRemaining(2);
  expect(selectedQuantity.textContent).toBe('2');
  expect(increase.disabled).toBe(true);

  fireEvent.click(decrease);
  expect(selectedQuantity.textContent).toBe('1');
  expect(decrease.disabled).toBe(true);
  expect(increase.disabled).toBe(false);

  await act(async () => {
    fireEvent.click(getButton('Add to cart'));
  });
  expectRemaining(1);
  expect(increase.disabled).toBe(true);

  await act(async () => {
    fireEvent.click(getButton('Add to cart'));
  });
  expectSoldOut();
  expect(screen.queryByLabelText(en.ProductDetails.quantity)).toBeNull();
});
