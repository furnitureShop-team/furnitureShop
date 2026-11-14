import { NextIntlClientProvider } from 'next-intl';
import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import enMessages from '../src/messages/en.json';
import kyMessages from '../src/messages/ky.json';
import ruMessages from '../src/messages/ru.json';
import AdminUsersPage from '../src/app/[locale]/admin/users/page';
import {
  getAdminUsers,
  getRoleAssignmentAudit,
  updateAdminUserRole,
} from '@/lib/adminUsersApi';

afterEach(() => {
  cleanup();
});

vi.mock('@/lib/adminUsersApi', () => ({
  getAdminUsers: vi.fn(),
  getRoleAssignmentAudit: vi.fn(),
  updateAdminUserRole: vi.fn(),
  createAdminUser: vi.fn(),
}));

const warehouseUser = {
  id: 'warehouse-user',
  email: 'warehouse@example.com',
  username: 'warehouse-user',
  displayName: 'Warehouse User',
  role: 'WAREHOUSE' as const,
  userType: 'INDIVIDUAL' as const,
  createdAt: '2026-11-14T00:00:00.000Z',
};

const customerUser = {
  ...warehouseUser,
  role: 'USER' as const,
};

function renderPage() {
  return render(
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <AdminUsersPage />
    </NextIntlClientProvider>,
  );
}

describe('admin user role assignment', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    Element.prototype.scrollIntoView = vi.fn();

    vi.mocked(getAdminUsers).mockResolvedValue({
      data: [customerUser],
      total: 1,
      page: 1,
      limit: 25,
      totalPages: 1,
    });

    vi.mocked(getRoleAssignmentAudit).mockResolvedValue({
      data: [],
      total: 0,
      page: 1,
      limit: 25,
      totalPages: 0,
    });

    vi.mocked(updateAdminUserRole).mockImplementation(
      async (_id, role) => ({
        ...warehouseUser,
        role,
      }),
    );
  });

  it('shows an existing WAREHOUSE role as selected', async () => {
    vi.mocked(getAdminUsers).mockResolvedValue({
      data: [warehouseUser],
      total: 1,
      page: 1,
      limit: 25,
      totalPages: 1,
    });

    const user = userEvent.setup();
    renderPage();

    const roleSelector = await screen.findByRole('combobox', {
      name: 'Role for Warehouse User',
    });

    expect(roleSelector.textContent).toContain('Warehouse staff');

    await user.click(roleSelector);

    const options = await screen.findByRole('listbox');

    expect(
      within(options).getByRole('option', { name: 'Warehouse staff' }),
    ).toBeTruthy();

    expect(
      within(options).queryByRole('option', { name: 'Administrator' }),
    ).toBeNull();
  });

  it('lets an administrator assign and revoke WAREHOUSE', async () => {
    const user = userEvent.setup();
    renderPage();

    await screen.findByRole('combobox', {
      name: 'Role for Warehouse User',
    });

    await user.click(
      screen.getByRole('combobox', {
        name: 'Role for Warehouse User',
      }),
    );

    const options = await screen.findByRole('listbox');

    await user.click(
      within(options).getByRole('option', { name: 'Warehouse staff' }),
    );

    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', {
        name: 'Confirm change',
      }),
    );

    await waitFor(() => {
      expect(updateAdminUserRole).toHaveBeenNthCalledWith(
        1,
        'warehouse-user',
        'WAREHOUSE',
      );
    });

    await waitFor(() => {
      expect(
        screen.getByRole('combobox', {
          name: 'Role for Warehouse User',
        }).textContent,
      ).toContain('Warehouse staff');
    });

    await user.click(
      screen.getByRole('combobox', {
        name: 'Role for Warehouse User',
      }),
    );

    const updatedOptions = await screen.findByRole('listbox');

    await user.click(
      within(updatedOptions).getByRole('option', { name: 'Customer' }),
    );

    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', {
        name: 'Confirm change',
      }),
    );

    await waitFor(() => {
      expect(updateAdminUserRole).toHaveBeenNthCalledWith(
        2,
        'warehouse-user',
        'USER',
      );
    });
  });

  it('has a WAREHOUSE role label in Russian, Kyrgyz, and English', () => {
    expect(typeof ruMessages.AdminUsers.roles.WAREHOUSE).toBe('string');
    expect(typeof kyMessages.AdminUsers.roles.WAREHOUSE).toBe('string');
    expect(typeof enMessages.AdminUsers.roles.WAREHOUSE).toBe('string');

    expect(ruMessages.AdminUsers.roles.WAREHOUSE).not.toBe('WAREHOUSE');
    expect(kyMessages.AdminUsers.roles.WAREHOUSE).not.toBe('WAREHOUSE');
    expect(enMessages.AdminUsers.roles.WAREHOUSE).not.toBe('WAREHOUSE');
  });
});