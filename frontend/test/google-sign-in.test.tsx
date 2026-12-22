import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import GoogleSignIn from '@/components/GoogleSignIn';
import { getGoogleClientId } from '@/lib/googleConfig';

const mocks = vi.hoisted(() => ({
  login:
    vi.fn<
      (credentials: { idToken: string; password?: string }) => Promise<string>
    >(),
  replace: vi.fn(),
  initialize:
    vi.fn<
      (config: {
        client_id: string;
        callback: (response: { credential?: string }) => void;
      }) => void
    >(),
  renderButton: vi.fn(),
  searchParams: new URLSearchParams('returnTo=%2Fen%2Fcatalog'),
  router: { replace: vi.fn() },
}));

vi.mock('next/script', async () => {
  const { useEffect } = await import('react');

  return {
    default: function MockScript({ onReady }: { onReady?: () => void }) {
      useEffect(() => {
        onReady?.();
      }, [onReady]);

      return null;
    },
  };
});

vi.mock('next/navigation', () => ({
  useRouter: () => mocks.router,
  useSearchParams: () => mocks.searchParams,
}));

vi.mock('next-intl', () => ({
  useLocale: () => 'en',
  useTranslations: () =>
    Object.assign((key: string) => key, {
      rich: (key: string, values: Record<string, unknown>) =>
        `${key}:${String(values.email)}`,
    }),
}));

vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

// A Google ID token whose payload carries the account email.
const tokenFor = (email: string) =>
  `header.${btoa(JSON.stringify({ email }))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')}.signature`;

vi.mock('@/store/useAuthStore', () => ({
  useAuthStore: (
    selector: (state: { loginWithGoogle: typeof mocks.login }) => unknown,
  ) => selector({ loginWithGoogle: mocks.login }),
}));

vi.mock('@/lib/googleConfig', () => ({
  getGoogleClientId: vi.fn(),
}));

beforeEach(() => {
  vi.resetAllMocks();

  vi.mocked(getGoogleClientId).mockResolvedValue('test-client-id');

  vi.stubGlobal('google', {
    accounts: {
      id: {
        initialize: mocks.initialize,
        renderButton: mocks.renderButton,
      },
    },
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

async function sendCredential(credential?: string) {
  await waitFor(() => {
    expect(mocks.initialize).toHaveBeenCalledOnce();
  });

  const config = mocks.initialize.mock.calls[0][0];

  await act(async () => {
    config.callback({ credential });
  });
}

describe('GoogleSignIn', () => {
  it('hides the button when the API has no client ID', async () => {
    vi.mocked(getGoogleClientId).mockResolvedValue(null);

    const { container } = render(<GoogleSignIn />);

    await waitFor(() => expect(getGoogleClientId).toHaveBeenCalled());
    expect(container.firstChild).toBeNull();
    expect(mocks.initialize).not.toHaveBeenCalled();
  });

  it('uses the client ID the API reports', async () => {
    render(<GoogleSignIn />);

    await waitFor(() => {
      expect(mocks.initialize).toHaveBeenCalledWith(
        expect.objectContaining({ client_id: 'test-client-id' }),
      );
    });
    // The light button is used on both storefront themes.
    expect(mocks.renderButton).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ theme: 'outline' }),
    );
  });

  it('signs in and redirects to the safe return path', async () => {
    mocks.login.mockResolvedValueOnce('success');

    render(<GoogleSignIn />);

    await sendCredential('google-id-token');

    await waitFor(() => {
      expect(mocks.login).toHaveBeenCalledWith({
        idToken: 'google-id-token',
      });
      expect(mocks.router.replace).toHaveBeenCalledWith('/en/catalog');
    });
  });

  it('keeps the regular form usable when no credential is returned', async () => {
    render(
      <>
        <form>
          <input aria-label="Email" />
        </form>
        <GoogleSignIn />
      </>,
    );

    await sendCredential();

    expect(mocks.login).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).toBeNull();

    const email = screen.getByRole('textbox', { name: 'Email' });
    fireEvent.change(email, { target: { value: 'test@example.com' } });

    expect((email as HTMLInputElement).value).toBe('test@example.com');
  });

  it.each(['unauthorized', 'rateLimit', 'network', 'error'] as const)(
    'shows the localized %s error',
    async (result) => {
      mocks.login.mockResolvedValueOnce(result);

      render(<GoogleSignIn />);

      await sendCredential('google-id-token');

      expect((await screen.findByRole('alert')).textContent).toBe(result);
      expect(mocks.router.replace).not.toHaveBeenCalled();
    },
  );

  it('asks for the password in a dialog, without an error, when the account exists', async () => {
    const idToken = tokenFor('owner@gmail.com');
    mocks.login
      .mockResolvedValueOnce('passwordRequired')
      .mockResolvedValueOnce('success');

    render(<GoogleSignIn />);

    await sendCredential(idToken);

    const dialog = await screen.findByRole('dialog', { name: 'linkTitle' });
    expect(dialog.textContent).toContain('linkDescription:owner@gmail.com');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(
      screen.getByRole('link', { name: 'forgotPassword' }).getAttribute('href'),
    ).toBe('/forgot-password');

    fireEvent.change(screen.getByLabelText('password'), {
      target: { value: 'existing-password' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'linkSubmit' }));

    await waitFor(() => {
      expect(mocks.login).toHaveBeenLastCalledWith({
        idToken,
        password: 'existing-password',
      });
      expect(mocks.router.replace).toHaveBeenCalledWith('/en/catalog');
    });
  });

  it('shows a wrong password inside the dialog and keeps it open', async () => {
    mocks.login
      .mockResolvedValueOnce('passwordRequired')
      .mockResolvedValueOnce('passwordInvalid');

    render(<GoogleSignIn />);
    await sendCredential(tokenFor('owner@gmail.com'));

    fireEvent.change(await screen.findByLabelText('password'), {
      target: { value: 'wrong' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'linkSubmit' }));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe('passwordInvalid');
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(mocks.router.replace).not.toHaveBeenCalled();
  });

  it('renders the Google button again after cancelling the dialog', async () => {
    mocks.login.mockResolvedValueOnce('passwordRequired');

    render(<GoogleSignIn />);

    await sendCredential('google-id-token');

    const dialog = await screen.findByRole('dialog');
    // Without a readable email the generic text is used.
    expect(dialog.textContent).toContain('linkDescriptionNoEmail');
    fireEvent.click(screen.getAllByRole('button', { name: 'cancel' })[0]);

    await waitFor(() => {
      expect(mocks.renderButton).toHaveBeenCalledTimes(2);
    });

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
