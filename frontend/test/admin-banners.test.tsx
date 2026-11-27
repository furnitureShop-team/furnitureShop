import type { AnchorHTMLAttributes } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import axiosApi from '@/axios';
import AdminBannersPage from '../src/app/[locale]/admin/banners/page';
import enMessages from '../src/messages/en.json';

vi.mock('@/axios', () => ({
  default: { get: vi.fn(), patch: vi.fn(), post: vi.fn() },
}));

vi.mock('@/i18n/navigation', () => ({
  Link: (props: AnchorHTMLAttributes<HTMLAnchorElement>) => <a {...props} />,
}));

const banner = {
  id: 'banner-1',
  title: 'Existing banner',
  image: 'https://example.com/banner.webp',
  alt: 'Existing alt',
  link: '/catalog',
  isActive: true,
  sortOrder: 0,
  startsAt: '2026-11-01T00:00:00.123Z',
  endsAt: '2026-11-20T00:00:00.456Z',
};

function renderPage() {
  render(
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <AdminBannersPage />
    </NextIntlClientProvider>,
  );
}

describe('admin banner form', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:banner');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.mocked(axiosApi.get).mockResolvedValue({ data: [banner] });
    vi.mocked(axiosApi.patch).mockResolvedValue({ data: banner });
    vi.mocked(axiosApi.post).mockResolvedValue({ data: banner });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it.each([
    { fields: ['Alt text'], expected: { alt: null } },
    { fields: ['Link'], expected: { link: null } },
    { fields: [], expected: {} },
  ])(
    'sends only changed optional fields in JSON ($fields)',
    async ({ fields, expected }) => {
      const user = userEvent.setup();
      renderPage();
      await user.click(await screen.findByRole('button', { name: 'Edit' }));

      for (const label of fields) {
        await user.clear(screen.getByLabelText(label));
      }

      await user.click(screen.getByRole('button', { name: 'Save changes' }));
      await screen.findByText('Banner updated successfully.');

      expect(axiosApi.patch).toHaveBeenCalledExactlyOnceWith(
        '/banners/banner-1',
        {
          title: banner.title,
          isActive: banner.isActive,
          sortOrder: banner.sortOrder,
          ...expected,
        },
      );
    },
  );

  it.each([
    { alt: '', multipartAlt: 'null' },
    { alt: 'null', multipartAlt: ' null ' },
  ])(
    'keeps the multipart null marker distinct from entered text ($alt)',
    async ({ alt, multipartAlt }) => {
      const user = userEvent.setup();
      renderPage();
      await user.click(await screen.findByRole('button', { name: 'Edit' }));
      const altInput = screen.getByLabelText('Alt text');
      await user.clear(altInput);
      if (alt) await user.type(altInput, alt);
      await user.clear(screen.getByLabelText('Link'));

      const image = new File(['image'], 'replacement.png', {
        type: 'image/png',
      });
      await user.upload(screen.getByLabelText('Banner image'), image);
      await user.click(screen.getByRole('button', { name: 'Save changes' }));
      await screen.findByText('Banner updated successfully.');

      expect(axiosApi.patch).toHaveBeenCalledExactlyOnceWith(
        '/banners/banner-1',
        expect.any(FormData),
      );
      const formData = vi.mocked(axiosApi.patch).mock.calls[0][1] as FormData;
      expect(formData.get('alt')).toBe(multipartAlt);
      expect(formData.get('link')).toBe('null');
      expect(formData.get('image')).toBe(image);
      expect(formData.has('startsAt')).toBe(false);
      expect(formData.has('endsAt')).toBe(false);
    },
  );

  it('omits optional fields containing only whitespace on creation', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.type(await screen.findByLabelText('Title'), 'New banner');
    await user.type(screen.getByLabelText('Alt text'), '   ');
    await user.type(screen.getByLabelText('Link'), '   ');
    const image = new File(['image'], 'banner.png', { type: 'image/png' });
    await user.upload(screen.getByLabelText('Banner image'), image);
    const submit = screen.getByRole('button', { name: 'Create banner' });
    fireEvent.submit(submit.closest('form')!);
    await screen.findByText('Banner created successfully.');

    expect(axiosApi.post).toHaveBeenCalledExactlyOnceWith(
      '/banners',
      expect.any(FormData),
    );
    const formData = vi.mocked(axiosApi.post).mock.calls[0][1] as FormData;
    expect(formData.has('alt')).toBe(false);
    expect(formData.has('link')).toBe(false);
  });
});
