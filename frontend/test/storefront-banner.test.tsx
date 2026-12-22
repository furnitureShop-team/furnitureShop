import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import Image, { type ImageProps } from 'next/image';
import { NextIntlClientProvider } from 'next-intl';
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { hydrateRoot, type Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getImageRemotePatterns,
  prepareBannerImage,
} from '@/lib/imageRemotePatterns';
import Banner from '@/widgets/Banner/Banner';
import Countdown from '@/widgets/Banner/Countdown';
import en from '@/messages/en.json';
import ky from '@/messages/ky.json';
import ru from '@/messages/ru.json';

vi.mock('next/image', () => ({
  default: vi.fn<(props: ImageProps) => null>(() => null),
}));

vi.mock('@/i18n/navigation', () => ({ Link: () => null }));

const time = Date.parse('2030-01-01T00:00:00Z');
const deadline = (seconds: number) =>
  new Date(time + seconds * 1000).toISOString();

function localized(children: ReactNode, locale: 'en' | 'ky' | 'ru' = 'en') {
  return (
    <NextIntlClientProvider
      locale={locale}
      messages={{ en, ky, ru }[locale]}
      timeZone="UTC"
    >
      {children}
    </NextIntlClientProvider>
  );
}

function timerValues(timer = screen.getByRole('timer')) {
  return within(timer)
    .getAllByText(/^\d+$/)
    .map((part) => part.textContent);
}

function advance(seconds: number) {
  act(() => {
    vi.advanceTimersByTime(seconds * 1000);
  });
}

function ObservedCountdown({
  endsAt,
  onCommit,
}: {
  endsAt: string | null;
  onCommit: (content: string | null) => void;
}) {
  const host = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    onCommit(
      host.current?.querySelector('[role="timer"]')?.textContent ?? null,
    );
  }, [endsAt, onCommit]);

  return (
    <div ref={host}>
      <Countdown endsAt={endsAt} />
    </div>
  );
}

const defaultBanner = {
  id: 'banner-1',
  placement: 'SLIDER' as const,
  title: 'First promotion',
  subtitle: null,
  buttonText: null,
  image: '/banner.png',
  alt: null,
  link: null,
  sortOrder: 0,
  startsAt: null,
  endsAt: null,
  unoptimized: false,
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(time);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe('public image origin', () => {
  it('renders public asset images with optimization when the API is internal', () => {
    const image =
      'https://assets.example.test/static/uploads/banners/example.webp';
    const patterns = getImageRemotePatterns(
      'http://api:3001',
      'https://assets.example.test',
    );
    const prepared = prepareBannerImage(image, patterns);

    expect(prepared).toEqual({ image, unoptimized: false });
    expect(patterns).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ hostname: 'api' })]),
    );

    render(localized(<Banner banners={[{ ...defaultBanner, ...prepared }]} />));
    expect(vi.mocked(Image).mock.calls[0][0]).toMatchObject({
      src: image,
      unoptimized: false,
    });
  });

  it('reads the public origin from the environment', () => {
    vi.stubEnv('PUBLIC_API_URL', 'https://assets.example.test:8443');
    expect(getImageRemotePatterns('http://api:3001')[0]).toEqual({
      protocol: 'https',
      hostname: 'assets.example.test',
      port: '8443',
      pathname: '/static/**',
    });
  });

  it('falls back to the API origin when the public origin is missing', () => {
    vi.stubEnv('PUBLIC_API_URL', undefined);
    expect(getImageRemotePatterns('http://localhost:3001')[0]).toEqual({
      protocol: 'http',
      hostname: 'localhost',
      port: '3001',
      pathname: '/static/**',
    });
  });

  it('keeps the legacy external image fallback', () => {
    const patterns = getImageRemotePatterns(
      'http://api:3001',
      'https://assets.example.test',
    );
    expect(
      prepareBannerImage(
        'https://legacy.example/banner.webp?version=1',
        patterns,
      ),
    ).toEqual({
      image: 'https://legacy.example/banner.webp?version=1',
      unoptimized: true,
    });
  });

  it.each([
    'ftp://assets.example.test',
    'https://user:password@assets.example.test',
    'https://assets.example.test/static',
    'https://assets.example.test/?query=1',
    'https://assets.example.test/?',
    'https://assets.example.test/#',
    'https://assets.example.test/#fragment',
  ])('rejects an invalid public origin: %s', (origin) => {
    expect(() => getImageRemotePatterns('http://api:3001', origin)).toThrow();
  });
});

describe('storefront banner', () => {
  const remotePatterns = getImageRemotePatterns(
    'https://api.example.test:8443',
  );

  it.each([
    ['/banner.png', false],
    ['https://api.example.test:8443/static/banners/a.png?v=2', false],
    [
      'https:api.example.test:8443/static/banners/a.png?v=2',
      false,
      'https://api.example.test:8443/static/banners/a.png?v=2',
    ],
    ['https://images.unsplash.com/photo-1?fit=crop&w=800', false],
    [
      'https:/images.unsplash.com/photo-1?fit=crop&w=800',
      false,
      'https://images.unsplash.com/photo-1?fit=crop&w=800',
    ],
    ['https://images.unsplash.com:8443/photo-1', false],
    ['https://banner-assets.example.test/promo.png?v=2', true],
    [
      'https:banner-assets.example.test/promo.png?v=2',
      true,
      'https://banner-assets.example.test/promo.png?v=2',
    ],
    [
      'https:/banner-assets.example.test/promo.png?v=2',
      true,
      'https://banner-assets.example.test/promo.png?v=2',
    ],
    ['http://api.example.test:8443/static/banners/a.png', true],
    ['https://api.example.test/static/banners/a.png', true],
    ['https://api.example.test:8443/uploads/a.png', true],
    ['https://public-api.example.test:8443/static/banners/a.png', true],
  ])(
    'prepares %s for Image with unoptimized=%s',
    (image, unoptimized, src = image) => {
      const preparedImage = prepareBannerImage(image, remotePatterns);

      render(
        localized(
          <Banner banners={[{ ...defaultBanner, ...preparedImage }]} />,
        ),
      );

      expect(Image).toHaveBeenCalledTimes(1);
      expect(vi.mocked(Image).mock.calls[0][0]).toMatchObject({
        src,
        unoptimized,
      });
    },
  );

  it('keeps an HTTP backend eligible when its origin and path match', () => {
    const patterns = getImageRemotePatterns('http://localhost:3001');

    expect(
      prepareBannerImage(
        'http://localhost:3001/static/uploads/banners/a.png?v=2',
        patterns,
      ),
    ).toEqual({
      image: 'http://localhost:3001/static/uploads/banners/a.png?v=2',
      unoptimized: false,
    });
  });

  it.each(['', 'https://', 'banner.png', '//banner-assets.example.test/a.png'])(
    'renders the slide on the server without passing an invalid source (%s) to Image',
    (image) => {
      const preparedImage = prepareBannerImage(image, remotePatterns);
      const html = renderToString(
        localized(
          <Banner banners={[{ ...defaultBanner, ...preparedImage }]} />,
        ),
      );

      expect(html).toContain(defaultBanner.title);
      expect(Image).not.toHaveBeenCalled();
    },
  );

  it('switches slides with independent timers and leaves the undated slide without a timer', () => {
    const { unmount } = render(
      localized(
        <Banner
          banners={[
            { ...defaultBanner, endsAt: deadline(25) },
            {
              ...defaultBanner,
              id: 'banner-2',
              title: 'Second promotion',
              endsAt: deadline(47),
            },
            { ...defaultBanner, id: 'banner-3', title: 'Undated promotion' },
          ]}
        />,
      ),
    );

    const first = screen.getByRole('button', { name: 'Go to banner 1' });
    const second = screen.getByRole('button', { name: 'Go to banner 2' });
    const third = screen.getByRole('button', { name: 'Go to banner 3' });
    const firstSlide = within(
      screen.getByRole('heading', { name: 'First promotion' }).parentElement!,
    );
    const secondSlide = within(
      screen.getByRole('heading', { name: 'Second promotion' }).parentElement!,
    );
    const undated = within(
      screen.getByRole('heading', { name: 'Undated promotion' }).parentElement!,
    );

    expect(first.getAttribute('aria-current')).toBe('true');
    expect(timerValues(firstSlide.getByRole('timer'))).toEqual([
      '00',
      '00',
      '00',
      '25',
    ]);
    advance(1);
    fireEvent.click(screen.getByRole('button', { name: 'Next banner' }));
    expect(second.getAttribute('aria-current')).toBe('true');
    expect(timerValues(secondSlide.getByRole('timer'))).toEqual([
      '00',
      '00',
      '00',
      '46',
    ]);
    fireEvent.click(third);
    expect(third.getAttribute('aria-current')).toBe('true');
    expect(undated.queryByRole('timer')).toBeNull();
    fireEvent.click(first);
    expect(timerValues(firstSlide.getByRole('timer'))).toEqual([
      '00',
      '00',
      '00',
      '24',
    ]);

    expect(vi.getTimerCount()).toBe(3);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('banner countdown', () => {
  it('calculates each unit and decreases the remaining time each second', () => {
    render(
      localized(
        <Countdown endsAt={deadline(2 * 86400 + 3 * 3600 + 4 * 60 + 5)} />,
      ),
    );

    expect(timerValues()).toEqual(['02', '03', '04', '05']);
    advance(1);
    expect(timerValues()).toEqual(['02', '03', '04', '04']);
  });

  it.each([null, 'invalid', deadline(-1)])(
    'stays hidden for %s on mount',
    (endsAt) => {
      render(localized(<Countdown endsAt={endsAt} />));

      expect(screen.queryByRole('timer')).toBeNull();
      expect(vi.getTimerCount()).toBe(0);
    },
  );

  it.each([
    { from: deadline(25), to: deadline(47), remaining: '47' },
    { from: deadline(25), to: null, remaining: null },
    { from: deadline(25), to: 'invalid', remaining: null },
    { from: deadline(25), to: deadline(-1), remaining: null },
    { from: null, to: deadline(47), remaining: '47' },
    { from: 'invalid', to: deadline(47), remaining: '47' },
  ])(
    'does not commit stale digits for $from → $to',
    ({ from, to, remaining }) => {
      const onCommit = vi.fn();
      const { rerender, unmount } = render(
        localized(<ObservedCountdown endsAt={from} onCommit={onCommit} />),
      );

      rerender(
        localized(<ObservedCountdown endsAt={to} onCommit={onCommit} />),
      );

      expect(onCommit).toHaveBeenLastCalledWith(null);
      if (remaining === null) {
        expect(screen.queryByRole('timer')).toBeNull();
        expect(vi.getTimerCount()).toBe(0);
      } else {
        expect(timerValues()).toEqual(['00', '00', '00', remaining]);
        expect(vi.getTimerCount()).toBe(1);
      }

      unmount();
      expect(vi.getTimerCount()).toBe(0);
    },
  );

  it('hides the timer at expiry and clears the interval', () => {
    render(localized(<Countdown endsAt={deadline(2)} />));

    advance(1);
    expect(timerValues()).toEqual(['00', '00', '00', '01']);
    advance(1);
    expect(screen.queryByRole('timer')).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
    advance(2);
    expect(screen.queryByRole('timer')).toBeNull();
  });

  it.each([
    ['en', ['days', 'hours', 'minutes', 'seconds']],
    ['ky', ['күн', 'саат', 'мүнөт', 'секунд']],
    ['ru', ['дней', 'часов', 'минут', 'секунд']],
  ] as const)('renders all timer labels in %s', (locale, labels) => {
    render(localized(<Countdown endsAt={deadline(60)} />, locale));

    const timer = within(screen.getByRole('timer'));
    for (const label of labels) expect(timer.getByText(label)).toBeDefined();
  });

  it('hydrates the server markup without an error and starts one interval', async () => {
    const element = localized(<Countdown endsAt={deadline(25)} />);
    const container = document.createElement('div');
    container.innerHTML = renderToString(element);
    document.body.append(container);
    const onRecoverableError = vi.fn();
    let root: Root | undefined;

    try {
      expect(container.querySelector('[role="timer"]')).toBeNull();
      expect(vi.getTimerCount()).toBe(0);
      await act(async () => {
        root = hydrateRoot(container, element, { onRecoverableError });
      });

      expect(onRecoverableError).not.toHaveBeenCalled();
      expect(timerValues()).toEqual(['00', '00', '00', '25']);
      expect(vi.getTimerCount()).toBe(1);
    } finally {
      act(() => root?.unmount());
      container.remove();
    }

    expect(vi.getTimerCount()).toBe(0);
  });
});
