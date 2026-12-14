import type { AnchorHTMLAttributes } from 'react';
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { HeaderSearch } from '@/components/search/HeaderSearch';
import { SearchPageContent } from '@/components/search/SearchPageContent';
import { SearchResults } from '@/components/search/SearchResults';
import { SearchHighlight } from '@/components/SearchHighlight';
import { useStorefrontSearch } from '@/lib/useStorefrontSearch';
import { PublicProductsApiError } from '@/lib/publicProductsApi';
import { readStorefrontSearchQuery } from '@/lib/storefrontSearchQuery';
import type { Product } from '@/types/product';
import en from '../src/messages/en.json';
import ru from '../src/messages/ru.json';
import ky from '../src/messages/ky.json';

const navigation = vi.hoisted(() => ({ push: vi.fn(), pathname: '/catalog' }));
vi.mock('@/i18n/navigation', () => ({
  Link: ({
    onClick,
    prefetch,
    ...props
  }: AnchorHTMLAttributes<HTMLAnchorElement> & { prefetch?: boolean }) => {
    void prefetch;
    return (
      <a
        {...props}
        onClick={(event) => {
          event.preventDefault();
          onClick?.(event);
        }}
      />
    );
  },
  usePathname: () => navigation.pathname,
  useRouter: () => ({ push: navigation.push }),
}));
vi.mock('next/image', () => ({ default: () => <span aria-hidden="true" /> }));
vi.mock('@/components/ProductCard', () => ({
  ProductCard: ({
    product,
    searchQuery,
  }: {
    product: Product;
    searchQuery: string;
  }) => (
    <p>
      <SearchHighlight text={product.name} query={searchQuery} />
    </p>
  ),
}));

const fetchMock = vi.fn();
const empty = { data: [], total: 0, page: 1, limit: 25, totalPages: 0 };
const product: Product = {
  id: 'chair',
  name: 'Oak chair',
  slug: 'oak-chair',
  description: null,
  price: '100',
  oldPrice: null,
  currency: 'KGS',
  stock: 2,
  characteristics: null,
  isNew: false,
  isHit: false,
  isSale: false,
  categoryId: 'chairs',
  createdAt: '',
  updatedAt: '',
  images: [],
  category: {
    id: 'chairs',
    name: 'Chairs',
    slug: 'chairs',
    image: null,
    segment: 'COMMON',
    parentId: null,
    createdAt: '',
    updatedAt: '',
  },
};
const one = { data: [product], total: 1, page: 1, limit: 25, totalPages: 1 };
const query = readStorefrontSearchQuery('q=chair&sale=false').query;
const originalMethods = ['showModal', 'close'].map(
  (name) =>
    [
      name,
      Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, name),
    ] as const,
);
const previousFocus = new WeakMap<HTMLDialogElement, HTMLElement>();

beforeAll(() => {
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true,
    value: function (this: HTMLDialogElement) {
      previousFocus.set(this, document.activeElement as HTMLElement);
      this.setAttribute('open', '');
    },
  });
  Object.defineProperty(HTMLDialogElement.prototype, 'close', {
    configurable: true,
    value: function (this: HTMLDialogElement) {
      this.removeAttribute('open');
      previousFocus.get(this)?.focus();
    },
  });
});
afterAll(() => {
  for (const [name, descriptor] of originalMethods) {
    if (descriptor)
      Object.defineProperty(HTMLDialogElement.prototype, name, descriptor);
    else Reflect.deleteProperty(HTMLDialogElement.prototype, name);
  }
});
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockReset().mockImplementation(async () => Response.json(empty));
  navigation.pathname = '/catalog';
  window.history.replaceState(
    null,
    '',
    '/ru/catalog?categorySlug=chairs&sale=false&page=4',
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe.each([
  { locale: 'ru', messages: ru },
  { locale: 'ky', messages: ky },
  { locale: 'en', messages: en },
])('search UI in $locale', ({ locale, messages }) => {
  const t = messages.StorefrontSearch;
  function wrap(children: React.ReactNode) {
    return (
      <NextIntlClientProvider locale={locale} messages={messages}>
        {children}
      </NextIntlClientProvider>
    );
  }

  it('opens the dialog with focus and closes without requesting an empty query', async () => {
    const user = userEvent.setup();
    render(wrap(<HeaderSearch />));
    const trigger = screen.getByRole('button', { name: messages.Nav.search });
    await user.click(trigger);
    expect(
      screen.getByRole('dialog').getAttribute('aria-labelledby'),
    ).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole('searchbox'));
    expect(screen.getByText(t.initial)).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent(
      screen.getByRole('dialog'),
      new Event('cancel', { cancelable: true }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(trigger);
  });

  it('shows the all-results action only after finding matching products', async () => {
    render(wrap(<HeaderSearch />));
    await userEvent
      .setup()
      .click(screen.getByRole('button', { name: messages.Nav.search }));
    const input = screen.getByRole('searchbox');
    fireEvent.change(input, { target: { value: 'missing' } });
    expect(await screen.findByText(t.emptyTitle)).toBeTruthy();
    expect(screen.queryByRole('link', { name: t.allResults })).toBeNull();
    fetchMock.mockResolvedValueOnce(Response.json(one));
    fireEvent.change(input, { target: { value: 'chair' } });
    expect(
      await screen.findByRole('link', { name: t.allResults }),
    ).toBeTruthy();
    fireEvent.change(input, { target: { value: 'missing' } });
    expect(await screen.findByText(t.emptyTitle)).toBeTruthy();
    expect(screen.queryByRole('link', { name: t.allResults })).toBeNull();
  });

  it('closes immediately when reduced motion is requested', async () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({ matches: true })),
    );
    render(wrap(<HeaderSearch />));
    const trigger = screen.getByRole('button', { name: messages.Nav.search });
    await userEvent.setup().click(trigger);
    fireEvent.click(screen.getByRole('button', { name: t.close }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(trigger);
    expect(document.body.style.overflow).toBe('');
  });

  it('finishes closing before navigating to a preview product', async () => {
    fetchMock.mockResolvedValueOnce(Response.json(one));
    render(wrap(<HeaderSearch />));
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: messages.Nav.search }));
    fireEvent.change(screen.getByRole('searchbox'), {
      target: { value: 'chair' },
    });
    await user.click(await screen.findByRole('link', { name: /Oak chair/ }));
    expect(navigation.push).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog').dataset.closing).toBe('true');
    await waitFor(() =>
      expect(navigation.push).toHaveBeenCalledExactlyOnceWith('/catalog/chair'),
    );
    await waitFor(() => expect(document.querySelector('dialog')).toBeNull());
    expect(document.body.style.overflow).toBe('');
  });

  it('shows an initial page without fetching and clears to the filtered catalogue', async () => {
    const view = render(
      wrap(<SearchPageContent source="categorySlug=chairs&sale=false" />),
    );
    expect(screen.getByText(t.initial)).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
    view.rerender(
      wrap(
        <SearchPageContent
          key="query"
          source="q=chair&categorySlug=chairs&sale=false&page=4"
        />,
      ),
    );
    await userEvent
      .setup()
      .click(screen.getByRole('button', { name: t.clear }));
    const target = new URL(
      navigation.push.mock.calls[0][0],
      'https://shop.test',
    );
    expect(target.pathname).toBe('/catalog');
    expect(target.searchParams.get('categorySlug')).toBe('chairs');
    expect(target.searchParams.get('sale')).toBe('false');
    expect(target.searchParams.get('page')).toBe('1');
    expect(target.searchParams.has('q')).toBe(false);
  });

  it('renders successful empty results separately from invalid input', async () => {
    const view = render(wrap(<SearchPageContent source="q=chair" />));
    expect(await screen.findByText(t.emptyTitle)).toBeTruthy();
    view.rerender(wrap(<SearchPageContent key="invalid" source="q=a" />));
    expect(screen.getAllByText(t.tooShort).length).toBeGreaterThan(0);
    expect(screen.queryByText(t.emptyTitle)).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    [400, 'validation'],
    [429, 'rateLimit'],
    [500, 'server'],
    [0, 'network'],
  ] as const)('renders error %s with a retry action', (status, kind) => {
    render(
      wrap(
        <SearchResults
          state={{
            status: 'error',
            error: new PublicProductsApiError(status),
            retryAt: 0,
          }}
          query={query}
          onRetry={vi.fn()}
        />,
      ),
    );
    expect(screen.getByRole('alert').textContent).toContain(t[kind]);
    expect(screen.getByRole('button', { name: t.retry })).toBeTruthy();
    expect(screen.queryByText(t.emptyTitle)).toBeNull();
  });

  it('highlights literal matches and keeps filters in pagination links', () => {
    render(
      wrap(
        <SearchResults
          state={{
            status: 'success',
            data: { ...one, total: 3, limit: 1, totalPages: 3 },
          }}
          query={{ ...query, limit: 1 }}
          onRetry={vi.fn()}
        />,
      ),
    );
    expect(document.querySelector('mark')?.textContent).toBe('chair');
    const next = new URL(
      screen.getByRole('link', { name: t.next }).getAttribute('href')!,
      'https://shop.test',
    );
    expect(next.searchParams.get('q')).toBe('chair');
    expect(next.searchParams.get('sale')).toBe('false');
    expect(next.searchParams.get('limit')).toBe('1');
    expect(next.searchParams.get('page')).toBe('2');
  });
});

it('debounces previews and rejects an old response after the query changes', async () => {
  vi.useFakeTimers();
  const first = Promise.withResolvers<Response>();
  const second = Promise.withResolvers<Response>();
  fetchMock
    .mockReset()
    .mockReturnValueOnce(first.promise)
    .mockReturnValueOnce(second.promise);
  const { result, rerender } = renderHook(
    ({ search }) => useStorefrontSearch({ search, locale: 'en' }, null, 300),
    { initialProps: { search: 'chair' } },
  );
  await act(async () => {
    vi.advanceTimersByTime(299);
  });
  expect(fetchMock).not.toHaveBeenCalled();
  await act(async () => {
    vi.advanceTimersByTime(1);
  });
  const oldSignal = fetchMock.mock.calls[0][1].signal as AbortSignal;
  rerender({ search: 'table' });
  expect(oldSignal.aborted).toBe(true);
  await act(async () => {
    vi.advanceTimersByTime(300);
  });
  await act(async () => {
    second.resolve(Response.json(empty));
  });
  expect(result.current.state).toEqual({ status: 'success', data: empty });
  await act(async () => {
    first.resolve(Response.json(one));
  });
  expect(result.current.state).toEqual({ status: 'success', data: empty });
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

it('honours Retry-After without automatically retrying and unlocks submission afterwards', async () => {
  vi.useFakeTimers();
  fetchMock
    .mockReset()
    .mockResolvedValueOnce(
      new Response(null, { status: 429, headers: { 'retry-after': '1' } }),
    )
    .mockResolvedValueOnce(Response.json(empty));
  const { result } = renderHook(() =>
    useStorefrontSearch({ search: 'chair' }, null),
  );
  await act(async () => {
    vi.advanceTimersByTime(0);
  });
  expect(result.current.state.status).toBe('error');
  expect(result.current.rateLimited).toBe(true);
  act(() => result.current.retry());
  expect(fetchMock).toHaveBeenCalledTimes(1);
  await act(async () => {
    vi.advanceTimersByTime(1000);
  });
  expect(result.current.rateLimited).toBe(false);
  expect(fetchMock).toHaveBeenCalledTimes(1);
  act(() => result.current.retry());
  await act(async () => {
    vi.advanceTimersByTime(0);
  });
  expect(fetchMock).toHaveBeenCalledTimes(2);
  expect(result.current.state.status).toBe('success');
});
