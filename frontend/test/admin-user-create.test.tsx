import { NextIntlClientProvider } from 'next-intl';
import {
  cleanup,
  render,
  screen,
  waitFor,
  fireEvent,
  act,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import en from '../src/messages/en.json';
import ru from '../src/messages/ru.json';
import ky from '../src/messages/ky.json';
import AdminUsersPage from '@/app/[locale]/admin/users/page';
import {
  createAdminUser,
  getAdminUsers,
  getRoleAssignmentAudit,
} from '@/lib/adminUsersApi';

vi.mock('@/lib/adminUsersApi', () => ({
  createAdminUser: vi.fn(),
  getAdminUsers: vi.fn(),
  getRoleAssignmentAudit: vi.fn(),
  updateAdminUserRole: vi.fn(),
}));
const created = {
  id: 'staff',
  email: 'staff@example.com',
  username: 'staff',
  displayName: 'Staff',
  role: 'MANAGER' as const,
  userType: 'INDIVIDUAL' as const,
  createdAt: '2026-11-24T00:00:00Z',
};
const empty = { data: [], page: 1, limit: 25, total: 0, totalPages: 0 };

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  Element.prototype.scrollIntoView = vi.fn();
  vi.mocked(getAdminUsers).mockResolvedValue(empty);
  vi.mocked(getRoleAssignmentAudit).mockResolvedValue(empty);
  vi.mocked(createAdminUser).mockResolvedValue(created);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

async function openForm(locale = 'en', messages = en) {
  const user = userEvent.setup();
  render(
    <NextIntlClientProvider locale={locale} messages={messages}>
      <AdminUsersPage />
    </NextIntlClientProvider>,
  );
  await screen.findByText(messages.AdminUsers.empty);
  await user.click(
    screen.getByRole('button', { name: messages.AdminUsers.createUser }),
  );
  fireEvent.change(screen.getByLabelText(messages.AdminUsers.form.email), {
    target: { value: created.email },
  });
  fireEvent.change(screen.getByLabelText(messages.AdminUsers.form.username), {
    target: { value: created.username },
  });
  fireEvent.change(screen.getByLabelText(messages.AdminUsers.form.password), {
    target: { value: 'Password123!' },
  });
  const submit = () =>
    fireEvent.submit(
      screen
        .getByRole('button', { name: messages.AdminUsers.form.submit })
        .closest('form')!,
    );
  return { user, submit };
}

it.each([
  { locale: 'en', messages: en },
  { locale: 'ru', messages: ru },
  { locale: 'ky', messages: ky },
])(
  'explains conflicts in $locale and preserves the form',
  async ({ locale, messages }) => {
    vi.mocked(createAdminUser).mockRejectedValue({
      isAxiosError: true,
      response: {
        status: 409,
        data: { message: 'Email or username is already in use' },
      },
    });
    const { submit } = await openForm(locale, messages);
    submit();
    expect((await screen.findByRole('alert')).textContent).toBe(
      messages.AdminUsers.createConflict,
    );
    expect(
      (
        screen.getByLabelText(
          messages.AdminUsers.form.email,
        ) as HTMLInputElement
      ).value,
    ).toBe(created.email);
    expect(getAdminUsers).toHaveBeenCalledTimes(1);
  },
);

it.each([
  {
    status: 400,
    message: ['email must be an email', 'password is too short'],
    expected:
      'Check the form fields. Details: email must be an email; password is too short',
  },
  {
    status: 400,
    message: 'Password must be at most 72 bytes',
    expected:
      'Check the form fields. Details: Password must be at most 72 bytes',
  },
  {
    status: 400,
    message: [null, 42, ''],
    expected: en.AdminUsers.createValidationFallback,
  },
  {
    status: 500,
    message: 'Internal implementation detail',
    expected: en.AdminUsers.createError,
  },
])(
  'handles HTTP $status with message $message',
  async ({ status, message, expected }) => {
    vi.mocked(createAdminUser).mockRejectedValue({
      isAxiosError: true,
      response: { status, data: { message } },
    });
    const { submit } = await openForm();
    submit();
    expect((await screen.findByRole('alert')).textContent).toBe(expected);
  },
);

it('shows the fallback on network failure', async () => {
  vi.mocked(createAdminUser).mockRejectedValue(
    new Error('Network unavailable'),
  );
  const { submit } = await openForm();
  submit();
  expect((await screen.findByRole('alert')).textContent).toBe(
    en.AdminUsers.createError,
  );
});

it.each([
  { locale: 'en', messages: en },
  { locale: 'ru', messages: ru },
  { locale: 'ky', messages: ky },
])(
  'keeps a creation error when a pending user-list request succeeds in $locale',
  async ({ locale, messages }) => {
    const { user, submit } = await openForm(locale, messages);
    let resolveList!: (result: typeof empty) => void;
    vi.mocked(getAdminUsers).mockReturnValueOnce(
      new Promise((resolve) => {
        resolveList = resolve;
      }),
    );
    await user.type(
      screen.getByRole('searchbox', { name: messages.AdminUsers.searchLabel }),
      'staff',
    );
    await waitFor(() => expect(getAdminUsers).toHaveBeenCalledTimes(2));
    vi.mocked(createAdminUser).mockRejectedValueOnce({
      isAxiosError: true,
      response: {
        status: 409,
        data: { message: 'Email or username is already in use' },
      },
    });
    submit();
    await screen.findByText(messages.AdminUsers.createConflict);
    await act(async () => {
      resolveList(empty);
    });
    expect(screen.getByRole('alert').textContent).toBe(
      messages.AdminUsers.createConflict,
    );
    expect(
      (
        screen.getByLabelText(
          messages.AdminUsers.form.email,
        ) as HTMLInputElement
      ).value,
    ).toBe(created.email);
    expect(createAdminUser).toHaveBeenCalledTimes(1);
  },
);

it('keeps creation and list-loading failures separate', async () => {
  const { user, submit } = await openForm();
  let rejectList!: (error: Error) => void;
  vi.mocked(getAdminUsers).mockReturnValueOnce(
    new Promise((_resolve, reject) => {
      rejectList = reject;
    }),
  );
  await user.type(
    screen.getByRole('searchbox', { name: en.AdminUsers.searchLabel }),
    'staff',
  );
  await waitFor(() => expect(getAdminUsers).toHaveBeenCalledTimes(2));
  vi.mocked(createAdminUser).mockRejectedValueOnce(
    new Error('Network unavailable'),
  );
  submit();
  await screen.findByText(en.AdminUsers.createError);
  await act(async () => {
    rejectList(new Error('List unavailable'));
  });
  expect(screen.getByText(en.AdminUsers.createError)).toBeTruthy();
  expect(screen.getByText(en.AdminUsers.loadError)).toBeTruthy();
  expect(createAdminUser).toHaveBeenCalledTimes(1);
});

it.each(
  [
    { locale: 'en', messages: en },
    { locale: 'ru', messages: ru },
    { locale: 'ky', messages: ky },
  ].flatMap(({ locale, messages }) =>
    (['assignments', 'roles', 'history'] as const).map((tab) => ({
      locale,
      messages,
      tab,
    })),
  ),
)(
  'keeps creation success and retries only the GET from the $tab tab in $locale',
  async ({ locale, messages, tab }) => {
    const { user, submit } = await openForm(locale, messages);
    const success = messages.AdminUsers.userCreated
      .replace('{email}', created.email)
      .replace('{role}', messages.AdminUsers.roles.MANAGER);
    vi.mocked(getAdminUsers).mockRejectedValueOnce(
      new Error('Refresh unavailable'),
    );
    submit();
    await screen.findByText(messages.AdminUsers.usersRefreshWarning);
    expect(screen.getByText(success)).toBeTruthy();
    expect(screen.queryByText(messages.AdminUsers.createError)).toBeNull();
    expect(
      screen.queryByLabelText(messages.AdminUsers.form.password),
    ).toBeNull();
    if (tab !== 'assignments') {
      await user.click(
        screen.getByRole('tab', { name: messages.AdminUsers.tabs[tab] }),
      );
    }
    expect(getAdminUsers).toHaveBeenCalledTimes(2);
    await user.click(
      screen.getByRole('button', {
        name: messages.AdminUsers.retryUsersRefresh,
      }),
    );
    await waitFor(() => expect(getAdminUsers).toHaveBeenCalledTimes(3));
    expect(
      screen
        .getByRole('tab', { name: messages.AdminUsers.tabs.assignments })
        .getAttribute('aria-selected'),
    ).toBe('true');
    await waitFor(() =>
      expect(
        screen.queryByText(messages.AdminUsers.usersRefreshWarning),
      ).toBeNull(),
    );
    expect(getAdminUsers).toHaveBeenCalledTimes(3);
    expect(createAdminUser).toHaveBeenCalledTimes(1);
    expect(screen.getByText(success)).toBeTruthy();
  },
);
