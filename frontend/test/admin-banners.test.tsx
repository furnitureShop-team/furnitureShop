import type { AnchorHTMLAttributes } from 'react';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import axiosApi from '@/axios';
import AdminBannersPage from '../src/app/[locale]/admin/banners/page';
import enMessages from '../src/messages/en.json';
import kyMessages from '../src/messages/ky.json';
import ruMessages from '../src/messages/ru.json';

vi.mock('@/axios', () => ({
  default: { get: vi.fn(), patch: vi.fn(), post: vi.fn(), delete: vi.fn() },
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

const messages = { en: enMessages, ky: kyMessages, ru: ruMessages };
const initialTimeZone = process.env.TZ;

function setTestTimeZone(timeZone: string) {
  process.env.TZ = timeZone;
  expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(timeZone);
}

function renderPage(locale: keyof typeof messages = 'en') {
  render(
    <NextIntlClientProvider locale={locale} messages={messages[locale]}>
      <AdminBannersPage />
    </NextIntlClientProvider>,
  );
}

function dateInputs() {
  return {
    start: screen.getByLabelText<HTMLInputElement>('Start date and time'),
    end: screen.getByLabelText<HTMLInputElement>('End date and time'),
  };
}

function changeDate(input: HTMLInputElement, value: string) {
  fireEvent.change(input, { target: { value } });
}

describe('admin banner form', () => {
  beforeEach(() => {
    setTestTimeZone('UTC');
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
    if (initialTimeZone === undefined) {
      delete process.env.TZ;
    } else {
      process.env.TZ = initialTimeZone;
    }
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
    expect(formData.has('startsAt')).toBe(false);
    expect(formData.has('endsAt')).toBe(false);
  });

  it('creates a hero banner with optional translations', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('tab', { name: /Hero banner/ }));
    await user.type(screen.getByLabelText('Title'), 'Уютный дом');
    await user.type(screen.getByLabelText('Subtitle'), 'Мебель для жизни');
    await user.type(screen.getByLabelText('Button text'), 'В каталог');
    await user.type(screen.getByLabelText('Title (English)'), 'Cozy home');
    await user.type(screen.getByLabelText('Button text (Kyrgyz)'), '   ');
    const image = new File(['image'], 'hero.png', { type: 'image/png' });
    await user.upload(screen.getByLabelText('Banner image'), image);
    fireEvent.submit(
      screen.getByRole('button', { name: 'Create banner' }).closest('form')!,
    );
    await screen.findByText('Banner created successfully.');

    const formData = vi.mocked(axiosApi.post).mock.calls[0][1] as FormData;
    expect(formData.get('placement')).toBe('HERO');
    expect(formData.get('subtitle')).toBe('Мебель для жизни');
    expect(formData.get('buttonText')).toBe('В каталог');
    expect(formData.get('titleEn')).toBe('Cozy home');
    expect(formData.has('buttonTextKy')).toBe(false);
    expect(formData.has('titleKy')).toBe(false);
  });

  it('shows slider and hero banners on separate tabs', async () => {
    const user = userEvent.setup();
    vi.mocked(axiosApi.get).mockResolvedValue({
      data: [
        banner,
        { ...banner, id: 'hero-1', title: 'Big hero', placement: 'HERO' },
      ],
    });
    renderPage();
    expect(
      await screen.findByRole('article', { name: 'Existing banner' }),
    ).toBeTruthy();
    expect(screen.queryByRole('article', { name: 'Big hero' })).toBeNull();

    await user.click(screen.getByRole('tab', { name: /Hero banner/ }));
    expect(screen.getByRole('article', { name: 'Big hero' })).toBeTruthy();
    expect(
      screen.queryByRole('article', { name: 'Existing banner' }),
    ).toBeNull();
  });

  it('turns a banner off with its switch', async () => {
    const user = userEvent.setup();
    vi.mocked(axiosApi.patch).mockResolvedValue({
      data: { ...banner, isActive: false },
    });
    renderPage();
    const toggle = await screen.findByRole('switch', {
      name: /Existing banner/,
    });
    expect((toggle as HTMLInputElement).checked).toBe(true);
    await user.click(toggle);
    expect(axiosApi.patch).toHaveBeenCalledWith('/banners/banner-1', {
      isActive: false,
    });
    await vi.waitFor(() =>
      expect(
        (
          screen.getByRole('switch', {
            name: /Existing banner/,
          }) as HTMLInputElement
        ).checked,
      ).toBe(false),
    );
  });

  it('hides hero-only fields for slider banners', async () => {
    renderPage();
    await screen.findByLabelText('Title');
    expect(screen.queryByLabelText('Subtitle')).toBeNull();
    expect(screen.queryByLabelText('Button text (English)')).toBeNull();
    expect(screen.getByLabelText('Alt text (Kyrgyz)')).toBeTruthy();
  });

  it.each([
    {
      locale: 'en',
      starts: 'Starts:',
      ends: 'Ends:',
      zone: 'Browser time zone: Asia/Bishkek',
    },
    {
      locale: 'ru',
      starts: 'Начало:',
      ends: 'Окончание:',
      zone: 'Часовой пояс браузера: Asia/Bishkek',
    },
    {
      locale: 'ky',
      starts: 'Башталышы:',
      ends: 'Аякташы:',
      zone: 'Браузердин убакыт алкагы: Asia/Bishkek',
    },
  ] as const)(
    'formats the table and labels open bounds in $locale',
    async ({ locale, starts, ends, zone }) => {
      setTestTimeZone('Asia/Bishkek');
      vi.mocked(axiosApi.get).mockResolvedValue({
        data: [
          banner,
          {
            ...banner,
            id: 'open',
            title: 'Open schedule',
            startsAt: null,
            endsAt: null,
          },
          {
            ...banner,
            id: 'invalid',
            title: 'Unavailable date',
            startsAt: 'invalid',
            endsAt: null,
          },
        ],
      });
      renderPage(locale);
      const formatter = new Intl.DateTimeFormat(locale, {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: 'Asia/Bishkek',
      });
      const scheduled = within(
        await screen.findByRole('article', { name: /Existing banner/ }),
      );
      expect(
        scheduled.getByText(
          `${starts} ${formatter.format(new Date(banner.startsAt))}`,
        ),
      ).toBeDefined();
      expect(
        scheduled.getByText(
          `${ends} ${formatter.format(new Date(banner.endsAt))}`,
        ),
      ).toBeDefined();
      expect(screen.getAllByText(zone).length).toBeGreaterThan(0);
      const open = within(
        screen.getByRole('article', { name: /Open schedule/ }),
      );
      expect(
        open.getByText(messages[locale].AdminBanners.noStartDate),
      ).toBeDefined();
      expect(
        open.getByText(messages[locale].AdminBanners.noEndDate),
      ).toBeDefined();
      const invalid = within(
        screen.getByRole('article', { name: /Unavailable date/ }),
      );
      expect(
        invalid.getByText(
          messages[locale].AdminBanners.scheduleDateUnavailable,
        ),
      ).toBeDefined();
    },
  );

  it.each([
    {
      timeZone: 'UTC',
      utcStart: '2026-11-10T10:30:00.000Z',
      utcEnd: '2026-11-10T11:30:15.000Z',
    },
    {
      timeZone: 'Asia/Bishkek',
      utcStart: '2026-11-10T04:30:00.000Z',
      utcEnd: '2026-11-10T05:30:15.000Z',
    },
  ])(
    'creates a schedule with an image in $timeZone',
    async ({ timeZone, utcStart, utcEnd }) => {
      setTestTimeZone(timeZone);
      const user = userEvent.setup();
      renderPage();
      await user.type(
        await screen.findByLabelText('Title'),
        'New scheduled banner',
      );
      const { start, end } = dateInputs();
      changeDate(start, '2026-11-10T10:30');
      changeDate(end, '2026-11-10T11:30:15');
      const image = new File(['image'], 'banner.png', { type: 'image/png' });
      await user.upload(screen.getByLabelText('Banner image'), image);
      expect(start.validity.valid).toBe(true);
      expect(end.validity.valid).toBe(true);
      const submit = screen.getByRole('button', { name: 'Create banner' });
      fireEvent.submit(submit.closest('form')!);
      await screen.findByText('Banner created successfully.');
      expect(axiosApi.post).toHaveBeenCalledExactlyOnceWith(
        '/banners',
        expect.any(FormData),
      );
      const payload = vi.mocked(axiosApi.post).mock.calls[0][1] as FormData;
      expect(payload.get('startsAt')).toBe(utcStart);
      expect(payload.get('endsAt')).toBe(utcEnd);
      expect(payload.get('image')).toBe(image);
    },
  );

  it.each([false, true])(
    'edits one or both dates in JSON (both = %s)',
    async (bothDates) => {
      setTestTimeZone('Asia/Bishkek');
      const user = userEvent.setup();
      renderPage();
      await user.click(await screen.findByRole('button', { name: 'Edit' }));
      const { start, end } = dateInputs();
      expect(start.value).toBe('2026-11-01T06:00');
      expect(end.value).toBe('2026-11-20T06:00');
      changeDate(end, '2026-11-18T06:00');
      if (bothDates) changeDate(start, '2026-11-02T08:00:05');
      await user.click(screen.getByRole('button', { name: 'Save changes' }));
      await screen.findByText('Banner updated successfully.');

      const payload = vi.mocked(axiosApi.patch).mock.calls[0][1];
      expect(payload).toMatchObject({ endsAt: '2026-11-18T00:00:00.000Z' });
      if (bothDates) {
        expect(payload).toMatchObject({ startsAt: '2026-11-02T02:00:05.000Z' });
      } else {
        expect(payload).not.toHaveProperty('startsAt');
      }
    },
  );

  it('clears an existing date via JSON while omitting the other date', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Edit' }));
    await user.clear(dateInputs().end);
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await screen.findByText('Banner updated successfully.');
    const payload = vi.mocked(axiosApi.patch).mock.calls[0][1];
    expect(payload).toMatchObject({ endsAt: null });
    expect(payload).not.toHaveProperty('startsAt');
  });

  it.each([false, true])(
    'clears dates with the new image in one multipart request (both = %s)',
    async (bothDates) => {
      const user = userEvent.setup();
      renderPage();
      await user.click(await screen.findByRole('button', { name: 'Edit' }));
      const { start, end } = dateInputs();
      await user.clear(start);
      if (bothDates) await user.clear(end);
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
      const payload = vi.mocked(axiosApi.patch).mock.calls[0][1] as FormData;
      expect(payload.get('image')).toBe(image);
      expect(payload.get('startsAt')).toBe('null');
      expect(payload.has('endsAt')).toBe(bothDates);
      if (bothDates) expect(payload.get('endsAt')).toBe('null');
    },
  );

  it('rejects a changed end earlier than the unchanged start including milliseconds', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Edit' }));
    const { end } = dateInputs();
    changeDate(end, '2026-11-01T00:00');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect((await screen.findByRole('alert')).textContent).toBe(
      enMessages.AdminBanners.dateRangeInvalid,
    );
    expect(end.getAttribute('aria-invalid')).toBe('true');
    expect(end.getAttribute('aria-describedby')).toContain(
      'banner-schedule-error',
    );
    expect(axiosApi.patch).not.toHaveBeenCalled();
  });

  it.each([false, true])(
    'preserves the repeated-hour end when editing (change start = %s)',
    async (changeStart) => {
      setTestTimeZone('America/New_York');
      expect(new Date('2026-11-01T05:45:00.123Z').getTimezoneOffset()).toBe(
        240,
      );
      expect(new Date('2026-11-01T06:15:00.456Z').getTimezoneOffset()).toBe(
        300,
      );
      vi.mocked(axiosApi.get).mockResolvedValue({
        data: [
          {
            ...banner,
            startsAt: '2026-11-01T05:45:00.123Z',
            endsAt: '2026-11-01T06:15:00.456Z',
          },
        ],
      });
      const user = userEvent.setup();
      renderPage();
      await user.click(await screen.findByRole('button', { name: 'Edit' }));
      const { start, end } = dateInputs();
      expect(start.value).toBe('2026-11-01T01:45');
      expect(end.value).toBe('2026-11-01T01:15');
      expect(end.validity.valid).toBe(true);
      await user.type(screen.getByLabelText('Title'), ' updated');
      if (changeStart) changeDate(start, '2026-11-01T00:45');
      await user.click(screen.getByRole('button', { name: 'Save changes' }));
      await screen.findByText('Banner updated successfully.');
      expect(axiosApi.patch).toHaveBeenCalledExactlyOnceWith(
        '/banners/banner-1',
        {
          title: 'Existing banner updated',
          isActive: true,
          sortOrder: 0,
          ...(changeStart ? { startsAt: '2026-11-01T04:45:00.000Z' } : {}),
        },
      );
    },
  );

  it.each([
    {
      input: '2026-03-08T02:30',
      error: enMessages.AdminBanners.dateLocalInvalid,
    },
    {
      input: '2026-11-01T01:30',
      error: enMessages.AdminBanners.dateLocalAmbiguous,
    },
  ])(
    'rejects an invalid or ambiguous local time $input in New York',
    async ({ input, error }) => {
      setTestTimeZone('America/New_York');
      const user = userEvent.setup();
      renderPage();
      await user.click(await screen.findByRole('button', { name: 'Edit' }));
      const { start } = dateInputs();
      changeDate(start, input);
      await user.click(screen.getByRole('button', { name: 'Save changes' }));
      expect((await screen.findByRole('alert')).textContent).toBe(error);
      expect(start.getAttribute('aria-invalid')).toBe('true');
      expect(start.getAttribute('aria-describedby')).toContain(
        'banner-schedule-time-zone',
      );
      expect(axiosApi.patch).not.toHaveBeenCalled();
    },
  );

  it('deletes through the existing admin icon action', async () => {
    const user = userEvent.setup();
    const confirm = vi.spyOn(window, 'confirm');
    vi.mocked(axiosApi.delete).mockResolvedValue({ status: 204 });
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Delete' }));
    const dialog = screen.getByRole('dialog', {
      name: enMessages.ConfirmationDialog.title,
    });
    expect(axiosApi.delete).not.toHaveBeenCalled();
    expect(dialog.textContent).toContain('Delete banner “Existing banner”?');
    await user.click(
      within(dialog).getByRole('button', {
        name: enMessages.ConfirmationDialog.confirm,
      }),
    );
    await screen.findByText('Banner deleted successfully.');
    expect(confirm).not.toHaveBeenCalled();
    expect(axiosApi.delete).toHaveBeenCalledExactlyOnceWith(
      '/banners/banner-1',
    );
    expect(screen.queryByText('Existing banner')).toBeNull();
  });
});
