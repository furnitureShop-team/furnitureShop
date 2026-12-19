import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { AnchorHTMLAttributes } from 'react';
import { afterEach, describe, expect, it, vi, type Mocked } from 'vitest';
import { ProductCard } from '@/components/ProductCard';
import { ProductDetails } from '@/components/ProductDetails';
import {
  cartApi,
  sessionCartApi,
  isUncertainCartError,
  type AddCartResult,
  type ServerCartItem,
} from '@/lib/cartApi';
import { useAuthStore } from '@/store/useAuthStore';
import type { AuthUser } from '@/types/auth';
import en from '@/messages/en.json';
import ky from '@/messages/ky.json';
import ru from '@/messages/ru.json';
import { useCartStore } from '@/store/useCartStore';
import type { Product } from '@/types/product';

vi.mock('@/i18n/navigation', () => ({
  Link: (props: AnchorHTMLAttributes<HTMLAnchorElement>) => <a {...props} />,
}));

vi.mock('@/lib/cartApi');
const api = {
  issueKey: vi.fn(async () => 'v2:' + Date.now() + ':' + crypto.randomUUID()),
  receipt: vi.fn(),
  get: vi.fn(),
  add: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
  clear: vi.fn(),
  merge: vi.fn(),
} as unknown as Mocked<ReturnType<typeof sessionCartApi>>;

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
  useAuthStore.setState(useAuthStore.getInitialState(), true);
  localStorage.clear();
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

describe.each([
  { name: 'ProductCard', Component: ProductCard, errorRole: 'button' },
  { name: 'ProductDetails', Component: ProductDetails, errorRole: 'alert' },
])('$name', ({ Component, errorRole }) => {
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
    const user = { id: 'account' } as AuthUser;
    useAuthStore.setState({
      user,
      isInitialized: true,
      wishlistSession: { user, accessToken: 'token' },
    });
    vi.mocked(sessionCartApi).mockReturnValue(api);
    vi.mocked(isUncertainCartError).mockReturnValue(false);
    let serverQuantity = 0;
    api.get.mockImplementation(async () => ({
      items: serverQuantity ? [serverItem(serverQuantity)] : [],
    }));
    await useCartStore.getState().setMode('authed');
    expect(api.get).toHaveBeenCalledOnce();
    renderProduct(Component, product.stock);
    expectRemaining(5);

    const firstAdd = Promise.withResolvers<AddCartResult>();
    api.add.mockReturnValueOnce(firstAdd.promise);
    fireEvent.click(getButton('Add to cart'));
    await waitFor(() =>
      expect(api.add).toHaveBeenCalledWith(product.id, 1, expect.any(String)),
    );
    expectRemaining(4);
    expect(getButton('...').disabled).toBe(true);
    serverQuantity = 1;
    await act(async () =>
      firstAdd.resolve({ ...serverItem(1), addedQuantity: 1 }),
    );
    api.add.mockImplementationOnce(async () => {
      serverQuantity = 4;
      return { ...serverItem(4), addedQuantity: 3 };
    });
    await act(() => useCartStore.getState().addToCart(product, 3));
    expectRemaining(1);
    api.add.mockImplementationOnce(async () => {
      serverQuantity = 5;
      return { ...serverItem(5), addedQuantity: 1 };
    });
    await act(async () => {
      fireEvent.click(getButton('Add to cart'));
    });
    await waitFor(() => expectSoldOut());

    const decrement = Promise.withResolvers<ServerCartItem>();
    api.update.mockReturnValueOnce(decrement.promise);
    act(() => {
      void useCartStore.getState().updateQuantity(product.id, 4);
    });
    await waitFor(() =>
      expect(api.update).toHaveBeenCalledWith(
        product.id,
        4,
        expect.any(String),
      ),
    );
    expectRemaining(1);
    expect(getButton('Add to cart').disabled).toBe(false);
    serverQuantity = 3;
    await act(async () => decrement.resolve(serverItem(3)));
    await waitFor(() => expectRemaining(2));

    const failedDecrement = Promise.withResolvers<ServerCartItem>();
    api.update.mockReturnValueOnce(failedDecrement.promise);
    act(() => {
      void useCartStore.getState().updateQuantity(product.id, 2);
    });
    await waitFor(() => expectRemaining(3));
    await act(async () => failedDecrement.reject(new Error('Update failed')));
    await waitFor(() => expectRemaining(2));

    api.remove.mockImplementationOnce(async () => {
      serverQuantity = 0;
      return { success: true };
    });
    await act(() => useCartStore.getState().removeFromCart(product.id));
    expect(api.remove).toHaveBeenCalledWith(product.id, expect.any(String));
    expectRemaining(5);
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
    const errorText = 'Could not add product to cart';
    const error =
      errorRole === 'button'
        ? screen.getByRole('button', { name: errorText })
        : screen.getByRole('alert');
    expect(error.textContent).toBe(errorText);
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
