import { NextIntlClientProvider } from 'next-intl';
import {
  act,
  cleanup,
  render,
  screen,
  within,
  waitFor,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import AdminUsersPage from '@/app/[locale]/admin/users/page';
import {
  type AdminUser,
  type ManagedStaffUser,
  getAdminUsers,
  getRoleAssignmentAudit,
  updateAdminUserRole,
} from '@/lib/adminUsersApi';

import en from '../src/messages/en.json';

vi.mock('@/lib/adminUsersApi', () => ({
  getAdminUsers: vi.fn(),
  getRoleAssignmentAudit: vi.fn(),
  createAdminUser: vi.fn(),
  updateAdminUserRole: vi.fn(),
}));

const employee: ManagedStaffUser = {
  id: 'staff-id',
  email: 'staff@example.com',
  username: 'staff',
  displayName: 'Staff Employee',
  role: 'MANAGER',
  userType: 'INDIVIDUAL',
  createdAt: '2026-11-24T00:00:00Z',
  canRevokeStaffAccess: true,
};

const emptyResult = {
  data: [],
  total: 0,
  page: 1,
  limit: 25,
  totalPages: 0,
};

const listResult = {
  ...emptyResult,
  data: [employee],
  total: 1,
  totalPages: 1,
};

beforeEach(() => {
  vi.resetAllMocks();

  Element.prototype.scrollIntoView = vi.fn();

  vi.mocked(getAdminUsers).mockResolvedValue(listResult);
  vi.mocked(getRoleAssignmentAudit).mockResolvedValue(emptyResult);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function renderPage() {
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <AdminUsersPage />
    </NextIntlClientProvider>,
  );
}

async function openConfirmation() {
  const user = userEvent.setup();

  renderPage();

  await user.click(
    await screen.findByRole('button', {
      name: 'Revoke access for Staff Employee',
    }),
  );

  return {
    user,
    dialog: screen.getByRole('dialog'),
  };
}

it('asks for confirmation before revoking staff access', async () => {
  const { user, dialog } = await openConfirmation();

  expect(dialog.textContent).toContain(employee.displayName);
  expect(dialog.textContent).toContain(employee.email);
  expect(dialog.textContent).toContain('Manager');

  expect(updateAdminUserRole).not.toHaveBeenCalled();

  await user.click(
    within(dialog).getByRole('button', {
      name: en.AdminUsers.cancel,
    }),
  );

  expect(screen.queryByRole('dialog')).toBeNull();
  expect(updateAdminUserRole).not.toHaveBeenCalled();
  expect(screen.getByText(employee.email)).toBeTruthy();
});

it('removes the employee only after a successful response', async () => {
  let resolveRequest!: (result: AdminUser) => void;

  vi.mocked(updateAdminUserRole).mockReturnValueOnce(
    new Promise((resolve) => {
      resolveRequest = resolve;
    }),
  );

  vi.mocked(getAdminUsers)
    .mockResolvedValueOnce(listResult)
    .mockResolvedValueOnce(emptyResult);

  const { user, dialog } = await openConfirmation();

  await user.click(
    within(dialog).getByRole('button', {
      name: en.AdminUsers.revokeStaffAccess,
    }),
  );

  expect(updateAdminUserRole).toHaveBeenCalledWith(employee.id, 'USER');

  expect(screen.getByText(employee.email, { exact: true })).toBeTruthy();

  await act(async () => {
    resolveRequest({
      ...employee,
      role: 'USER',
    });
  });

  await waitFor(() => {
    expect(getAdminUsers).toHaveBeenCalledTimes(2);
  });

  await screen.findByText(en.AdminUsers.empty);

  expect(screen.queryByText(employee.email, { exact: true })).toBeNull();
});

it.each([
  [403, en.AdminUsers.revokeForbidden],
  [404, en.AdminUsers.revokeNotFound],
])('keeps the employee in the list on HTTP %s', async (status, message) => {
  vi.mocked(updateAdminUserRole).mockRejectedValueOnce({
    isAxiosError: true,
    response: { status },
  });

  const { user, dialog } = await openConfirmation();

  await user.click(
    within(dialog).getByRole('button', {
      name: en.AdminUsers.revokeStaffAccess,
    }),
  );

  await screen.findByText(message);

  expect(screen.getByText(employee.email)).toBeTruthy();

  expect(getAdminUsers).toHaveBeenCalledTimes(1);
});

it('hides the action when the administrator has no permission', async () => {
  vi.mocked(getAdminUsers).mockResolvedValueOnce({
    ...listResult,
    data: [
      {
        ...employee,
        canRevokeStaffAccess: false,
      },
    ],
  });

  renderPage();

  await screen.findByText(employee.email);

  expect(
    screen.queryByRole('button', {
      name: 'Revoke access for Staff Employee',
    }),
  ).toBeNull();
});

it('keeps successful revocation separate from refresh failure', async () => {
  vi.mocked(updateAdminUserRole).mockResolvedValueOnce({
    ...employee,
    role: 'USER',
  });

  vi.mocked(getAdminUsers)
    .mockResolvedValueOnce(listResult)
    .mockRejectedValueOnce(new Error('Network unavailable'));

  const { user, dialog } = await openConfirmation();

  await user.click(
    within(dialog).getByRole('button', {
      name: en.AdminUsers.revokeStaffAccess,
    }),
  );

  await screen.findByText(en.AdminUsers.usersRefreshWarning);

  expect(
    screen.getByText(
      en.AdminUsers.revokeSuccess.replace('{email}', employee.email),
    ),
  ).toBeTruthy();

  expect(updateAdminUserRole).toHaveBeenCalledTimes(1);
});
