import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import axios from 'axios';
import axiosApi from '@/axios';
import AdminContactsPage from '../src/app/[locale]/admin/contacts/page';
import AdminCategoriesPage from '../src/app/[locale]/admin/categories/page';
import AdminProductsPage from '../src/app/[locale]/admin/products/page';
import AdminProductImages from '@/widgets/AdminProductImages/AdminProductImages';
import type { AdminProductImage } from '@/lib/adminProductsApi';
import en from '@/messages/en.json';

vi.mock('@/axios', () => ({
  default: { get: vi.fn(), delete: vi.fn(), patch: vi.fn() },
}));
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
}));
const routing = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));
vi.mock('@/i18n/navigation', () => ({
  Link: ({
    children,
    ...props
  }: import('react').AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a {...props}>{children}</a>
  ),
  useRouter: () => routing,
}));

const contact = {
  id: 'contact-1',
  type: 'PHONE',
  value: '+996 555 123 456',
  sortOrder: 0,
};
const social = {
  id: 'social-1',
  platform: 'INSTAGRAM',
  url: 'https://instagram.com/example',
};
const category = {
  id: 'category-1',
  name: 'Chairs',
  slug: 'chairs',
  parentId: null,
  segment: 'COMMON',
};
const product = {
  id: 'product-1',
  name: 'Chair',
  slug: 'chair',
  price: '100',
  currency: 'KGS',
  stock: 1,
  isActive: true,
  images: [],
};
const image: AdminProductImage = {
  id: 'image-1',
  productId: 'product-1',
  url: '/placeholder.png',
  alt: 'Chair photo',
  sortOrder: 0,
  isMain: true,
  type: 'IMAGE',
  createdAt: '2026-12-18T00:00:00Z',
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.mocked(axiosApi.get).mockImplementation(async (path) => {
    if (path === '/contacts/admin')
      return { data: { contacts: [contact], socialLinks: [social] } };
    if (path === '/categories') return { data: [category] };
    if (String(path).includes('/products/admin/list'))
      return {
        data: { data: [product], total: 1, page: 1, limit: 10, totalPages: 1 },
      };
    if (String(path).includes('/products/admin/'))
      return { data: { ...product, images: [] } };
    throw new Error(`Unexpected GET: ${path}`);
  });
  vi.mocked(axiosApi.delete).mockResolvedValue({ status: 204 });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const cases = [
  {
    name: 'contact',
    view: () => <AdminContactsPage />,
    label: en.AdminContacts.delete,
    index: 0,
    path: '/contacts/admin/contact-1',
  },
  {
    name: 'social link',
    view: () => <AdminContactsPage />,
    label: en.AdminContacts.delete,
    index: 1,
    path: '/contacts/admin/social-links/social-1',
  },
  {
    name: 'category',
    view: () => <AdminCategoriesPage />,
    label: en.AdminCategories.delete,
    index: 0,
    path: '/categories/category-1',
  },
  {
    name: 'product',
    view: () => <AdminProductsPage />,
    label: en.AdminProducts.delete,
    index: 0,
    path: '/products/product-1',
  },
  {
    name: 'image',
    view: () => (
      <AdminProductImages productId="product-1" initialImages={[image]} />
    ),
    label: en.AdminProductImages.delete,
    index: 0,
    path: '/products/product-1/images/image-1',
  },
];

function setup(view: () => import('react').ReactNode) {
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      {view()}
    </NextIntlClientProvider>,
  );
  return userEvent.setup();
}

describe.each(cases)('$name deletion', ({ view, label, index, path }) => {
  it('does not mutate on cancel, then confirms only once while pending', async () => {
    let finish!: (value: { status: number }) => void;
    vi.mocked(axiosApi.delete).mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const user = setup(view);
    const trigger = (await screen.findAllByRole('button', { name: label }))[
      index
    ];
    await user.click(trigger);
    expect(axiosApi.delete).not.toHaveBeenCalled();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(axiosApi.delete).not.toHaveBeenCalled();
    await user.click(trigger);
    const confirm = within(screen.getByRole('dialog')).getByRole('button', {
      name: en.ConfirmationDialog.confirm,
    });
    act(() => {
      fireEvent.click(confirm);
      fireEvent.click(confirm);
    });
    expect(axiosApi.delete).toHaveBeenCalledExactlyOnceWith(path);
    expect(screen.getByRole('dialog').getAttribute('aria-busy')).toBe('true');
    await act(async () => {
      finish({ status: 204 });
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(
      screen
        .getAllByRole('status')
        .some((item) => /completed|deleted/i.test(item.textContent ?? '')),
    ).toBe(true);
  });

  it('keeps data and shows an API refusal', async () => {
    vi.mocked(axiosApi.delete).mockRejectedValue(
      new axios.AxiosError('Forbidden', '403', undefined, undefined, {
        status: 403,
        data: {},
        statusText: 'Forbidden',
        headers: {},
        config: {} as never,
      }),
    );
    const user = setup(view);
    await user.click(
      (await screen.findAllByRole('button', { name: label }))[index],
    );
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', {
        name: en.ConfirmationDialog.confirm,
      }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByRole('alert').textContent).toBeTruthy();
    expect(
      screen.getAllByRole('button', { name: label }).length,
    ).toBeGreaterThan(index);
  });
});

it('does not describe a successful image deletion as failed when refresh fails', async () => {
  vi.mocked(axiosApi.get).mockRejectedValue(new Error('Refresh unavailable'));
  const user = setup(() => (
    <AdminProductImages productId="product-1" initialImages={[image]} />
  ));
  await user.click(
    screen.getByRole('button', { name: en.AdminProductImages.delete }),
  );
  await user.click(
    within(screen.getByRole('dialog')).getByRole('button', {
      name: en.ConfirmationDialog.confirm,
    }),
  );
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(screen.getByRole('alert').textContent).toBe(
    en.ConfirmationDialog.refreshError,
  );
  expect(screen.getByRole('status').textContent).toBe(
    en.ConfirmationDialog.success,
  );
  expect(
    screen.queryByRole('button', { name: en.AdminProductImages.delete }),
  ).toBeNull();
});

it('keeps a category removed if the post-deletion refresh fails', async () => {
  vi.mocked(axiosApi.get)
    .mockResolvedValueOnce({ data: [category] })
    .mockRejectedValue(new Error('Refresh unavailable'));
  const user = setup(() => <AdminCategoriesPage />);
  await user.click(
    await screen.findByRole('button', { name: en.AdminCategories.delete }),
  );
  await user.click(
    within(screen.getByRole('dialog')).getByRole('button', {
      name: en.ConfirmationDialog.confirm,
    }),
  );
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(screen.getByRole('alert').textContent).toBe(
    en.ConfirmationDialog.refreshError,
  );
  expect(screen.getByRole('status').textContent).toBe(
    en.AdminCategories.deleteSuccess,
  );
  expect(
    screen.queryByRole('button', { name: en.AdminCategories.delete }),
  ).toBeNull();
});

it('restores an inactive product without deletion confirmation', async () => {
  vi.mocked(axiosApi.get).mockResolvedValue({
    data: {
      data: [{ ...product, isActive: false }],
      total: 1,
      page: 1,
      limit: 10,
      totalPages: 1,
    },
  });
  vi.mocked(axiosApi.patch).mockResolvedValue({
    data: { ...product, isActive: true },
  });
  const user = setup(() => <AdminProductsPage />);
  await user.click(
    await screen.findByRole('button', { name: en.AdminProducts.restore }),
  );
  await waitFor(() => expect(axiosApi.patch).toHaveBeenCalledTimes(1));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(axiosApi.delete).not.toHaveBeenCalled();
});
