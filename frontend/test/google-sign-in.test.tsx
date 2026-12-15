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
  useTranslations: () => (key: string) => key,
}));

vi.mock('@/providers/StorefrontThemeProvider', () => ({
  useStorefrontTheme: () => ({ theme: 'light' }),
}));

vi.mock('@/store/useAuthStore', () => ({
  useAuthStore: (
    selector: (state: { loginWithGoogle: typeof mocks.login }) => unknown,
  ) => selector({ loginWithGoogle: mocks.login }),
}));

beforeEach(() => {
  vi.resetAllMocks();

  vi.stubEnv('NEXT_PUBLIC_GOOGLE_CLIENT_ID', 'test-client-id');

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
  it('hides the button without a client ID', () => {
    vi.stubEnv('NEXT_PUBLIC_GOOGLE_CLIENT_ID', '');

    const { container } = render(<GoogleSignIn />);

    expect(container.firstChild).toBeNull();
    expect(mocks.initialize).not.toHaveBeenCalled();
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

  it.each(['staff', 'unauthorized', 'rateLimit', 'network', 'error'] as const)(
    'shows the localized %s error',
    async (result) => {
      mocks.login.mockResolvedValueOnce(result);

      render(<GoogleSignIn />);

      await sendCredential('google-id-token');

      expect((await screen.findByRole('alert')).textContent).toBe(result);
      expect(mocks.router.replace).not.toHaveBeenCalled();
    },
  );

  it('requests the existing password before linking', async () => {
    mocks.login
      .mockResolvedValueOnce('passwordRequired')
      .mockResolvedValueOnce('success');

    render(<GoogleSignIn />);

    await sendCredential('google-id-token');

    const password = await screen.findByLabelText('password');

    fireEvent.change(password, {
      target: { value: 'existing-password' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'confirm' }));

    await waitFor(() => {
      expect(mocks.login).toHaveBeenLastCalledWith({
        idToken: 'google-id-token',
        password: 'existing-password',
      });
      expect(mocks.router.replace).toHaveBeenCalledWith('/en/catalog');
    });
  });

  it('renders the Google button again after cancelling password entry', async () => {
    mocks.login.mockResolvedValueOnce('passwordRequired');

    render(<GoogleSignIn />);

    await sendCredential('google-id-token');

    fireEvent.click(await screen.findByRole('button', { name: 'cancel' }));

    await waitFor(() => {
      expect(mocks.renderButton).toHaveBeenCalledTimes(2);
    });

    expect(screen.queryByLabelText('password')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
