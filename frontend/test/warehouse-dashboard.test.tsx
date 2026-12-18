import type { AnchorHTMLAttributes } from 'react';
import { NextIntlClientProvider } from 'next-intl';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import WarehouseDashboard, {
  type WarehouseSection,
} from '@/components/Warehouse/WarehouseDashboard';
import {
  getInventoryUnits,
  getStockMovements,
  getWarehouseProducts,
  getWarehouses,
  receiveInventory,
  transferInventoryUnits,
  updateInventoryUnitStatus,
  type InventoryUnit,
} from '@/lib/warehouseApi';
import enMessages from '../src/messages/en.json';

vi.mock('@/lib/warehouseApi', () => ({
  getInventoryUnits: vi.fn(),
  getStockMovements: vi.fn(),
  getWarehouseProducts: vi.fn(),
  getWarehouses: vi.fn(),
  receiveInventory: vi.fn(),
  transferInventoryUnits: vi.fn(),
  updateInventoryUnitStatus: vi.fn(),
  WAREHOUSE_PAGE_SIZE: 25,
}));

vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, ...props }: AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a href={href} {...props} />
  ),
}));

const labels = enMessages.Warehouse;
const mainWarehouse = {
  id: 'main',
  code: 'MAIN',
  name: 'Main warehouse',
  address: null,
  isPrimary: true,
  isActive: true,
};
const overflowWarehouse = {
  ...mainWarehouse,
  id: 'overflow',
  code: 'OVERFLOW',
  name: 'Overflow warehouse',
  isPrimary: false,
};
const unit: InventoryUnit = {
  id: 'unit-1',
  status: 'IN_STOCK',
  createdAt: '2026-11-04T12:00:00.000Z',
  product: { id: 'chair', name: 'Chair A', slug: 'chair-a' },
  warehouse: {
    id: mainWarehouse.id,
    code: mainWarehouse.code,
    name: mainWarehouse.name,
  },
};
const writtenOffUnit: InventoryUnit = { ...unit, status: 'WRITTEN_OFF' };
const emptyPage = { data: [], total: 0, page: 1, limit: 25, totalPages: 0 };
const unitsPage = { ...emptyPage, data: [unit], total: 1, totalPages: 1 };

function renderSection(section: WarehouseSection) {
  return render(
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <WarehouseDashboard section={section} />
    </NextIntlClientProvider>,
  );
}

async function confirmWriteOff(user: ReturnType<typeof userEvent.setup>) {
  const [writeOff] = await screen.findAllByRole('button', {
    name: labels.writeOffUnit,
  });
  await user.click(writeOff);

  const dialog = screen.getByRole('dialog');
  await user.click(
    within(dialog).getByRole('button', { name: labels.confirmDelete }),
  );
}

function refreshWarningForUnit(unit: InventoryUnit) {
  return (
    `${unit.product.name} was written off, ` +
    'but the list could not be refreshed. Reload the page in your browser.'
  );
}

function writeOffErrorForUnit(unit: InventoryUnit) {
  return `Could not write off ${unit.product.name}.`;
}

afterEach(cleanup);

beforeEach(() => {
  vi.resetAllMocks();

  vi.mocked(getWarehouses).mockResolvedValue([
    mainWarehouse,
    overflowWarehouse,
  ]);
  vi.mocked(getWarehouseProducts).mockResolvedValue([
    { id: 'chair', name: 'Chair A', isActive: true },
  ]);
  vi.mocked(getInventoryUnits).mockResolvedValue(unitsPage);
  vi.mocked(getStockMovements).mockResolvedValue(emptyPage);
  vi.mocked(receiveInventory).mockResolvedValue({ received: 1 });
  vi.mocked(transferInventoryUnits).mockResolvedValue({
    transferred: 1,
    destinationWarehouse: overflowWarehouse,
  });
  vi.mocked(updateInventoryUnitStatus).mockResolvedValue(writtenOffUnit);
});

describe('warehouse dashboard', () => {
  it('shows hidden products only in the transfer selector', async () => {
    const hiddenProduct = {
      id: 'hidden-chair',
      name: 'Hidden chair',
      isActive: false,
    };
    const activeProduct = {
      id: 'active-table',
      name: 'Active table',
      isActive: true,
    };

    vi.mocked(getWarehouseProducts).mockResolvedValue([
      hiddenProduct,
      activeProduct,
    ]);

    const user = userEvent.setup();
    renderSection('receive');

    const [receiveProductSelect, transferProductSelect] =
      await screen.findAllByRole('combobox', { name: labels.product });

    expect(receiveProductSelect.textContent).toBe(activeProduct.name);

    expect(transferProductSelect.textContent).toBe(
      `${hiddenProduct.name} (${labels.hiddenProduct})`,
    );

    await user.click(receiveProductSelect);

    const receiveOptions = await screen.findByRole('listbox', {
      name: labels.product,
    });

    expect(
      within(receiveOptions).queryByRole('option', {
        name: hiddenProduct.name,
      }),
    ).toBeNull();
    expect(
      within(receiveOptions).queryByRole('option', {
        name: activeProduct.name,
      }),
    ).not.toBeNull();

    await user.click(transferProductSelect);

    const transferOptions = await screen.findByRole('listbox', {
      name: labels.product,
    });

    expect(
      within(transferOptions).queryByRole('option', {
        name: `${hiddenProduct.name} (${labels.hiddenProduct})`,
      }),
    ).not.toBeNull();
    expect(
      within(transferOptions).queryByRole('option', {
        name: activeProduct.name,
      }),
    ).not.toBeNull();
  });
  it.each([
    {
      section: 'receive',
      heading: labels.receiveTitle,
      warehouses: 1,
      products: 1,
      units: 0,
      movements: 0,
    },
    {
      section: 'units',
      heading: labels.inventoryTitle,
      warehouses: 0,
      products: 0,
      units: 1,
      movements: 0,
    },
    {
      section: 'history',
      heading: labels.historyTitle,
      warehouses: 0,
      products: 0,
      units: 0,
      movements: 1,
    },
  ] as const)(
    'loads only the data required for $section',
    async ({ section, heading, warehouses, products, units, movements }) => {
      renderSection(section);
      await screen.findByRole('heading', { name: heading, level: 1 });

      expect(getWarehouses).toHaveBeenCalledTimes(warehouses);
      expect(getWarehouseProducts).toHaveBeenCalledTimes(products);
      expect(getInventoryUnits).toHaveBeenCalledTimes(units);
      expect(getStockMovements).toHaveBeenCalledTimes(movements);
      expect(screen.queryByRole('button', { name: /refresh/i })).toBeNull();
    },
  );

  it.each([
    { label: labels.receive, operation: receiveInventory },
    { label: labels.transfer, operation: transferInventoryUnits },
  ])(
    'keeps the current selector data after $label succeeds',
    async ({ label, operation }) => {
      const user = userEvent.setup();
      renderSection('receive');

      await user.click(await screen.findByRole('button', { name: label }));
      await screen.findByRole('status');

      expect(operation).toHaveBeenCalledTimes(1);
      expect(getWarehouses).toHaveBeenCalledTimes(1);
      expect(getWarehouseProducts).toHaveBeenCalledTimes(1);
      expect(getInventoryUnits).not.toHaveBeenCalled();
      expect(getStockMovements).not.toHaveBeenCalled();
    },
  );

  it('reloads the units section without repeating the successful write-off', async () => {
    vi.mocked(getInventoryUnits)
      .mockResolvedValueOnce(unitsPage)
      .mockRejectedValueOnce(new Error('List refresh failed'))
      .mockResolvedValueOnce({ ...unitsPage, data: [writtenOffUnit] });

    const user = userEvent.setup();
    const { unmount } = renderSection('units');
    await confirmWriteOff(user);

    expect((await screen.findByRole('alert')).textContent).toBe(
      refreshWarningForUnit(unit),
    );
    expect(screen.getByRole('status').textContent).toContain(
      labels.unitWrittenOff,
    );
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByRole('button', { name: /refresh/i })).toBeNull();
    expect(
      screen.queryAllByRole('button', { name: labels.writeOffUnit }),
    ).toHaveLength(0);
    expect(updateInventoryUnitStatus).toHaveBeenCalledTimes(1);
    expect(getInventoryUnits).toHaveBeenCalledTimes(2);

    // A browser reload mounts the dashboard with fresh state.
    unmount();
    renderSection('units');

    await screen.findAllByText(labels.statuses.WRITTEN_OFF);

    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('status')).toBeNull();
    expect(getInventoryUnits).toHaveBeenCalledTimes(3);
    expect(getInventoryUnits).toHaveBeenLastCalledWith(1, 25, {});
    expect(updateInventoryUnitStatus).toHaveBeenCalledTimes(1);
    expect(updateInventoryUnitStatus).toHaveBeenCalledWith(unit.id, {
      status: 'WRITTEN_OFF',
      note: labels.writeOffNote,
    });
    expect(getWarehouses).not.toHaveBeenCalled();
    expect(getWarehouseProducts).not.toHaveBeenCalled();
    expect(getStockMovements).not.toHaveBeenCalled();
  });

  it('shows an operation error when the write-off itself fails', async () => {
    vi.mocked(updateInventoryUnitStatus).mockRejectedValueOnce(
      new Error('Write-off failed'),
    );

    const user = userEvent.setup();
    renderSection('units');
    await confirmWriteOff(user);

    expect((await screen.findByRole('alert')).textContent).toBe(
      writeOffErrorForUnit(unit),
    );
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.queryByRole('button', { name: /refresh/i })).toBeNull();
    expect(updateInventoryUnitStatus).toHaveBeenCalledTimes(1);
    expect(getInventoryUnits).toHaveBeenCalledTimes(1);
  });

  it('keeps the refresh warning visible after a subsequent write-off failure', async () => {
    const secondUnit = { ...unit, id: 'unit-2' };

    vi.mocked(getInventoryUnits)
      .mockResolvedValueOnce({
        ...unitsPage,
        data: [unit, secondUnit],
        total: 2,
      })
      .mockRejectedValueOnce(new Error('List refresh failed'));

    vi.mocked(updateInventoryUnitStatus)
      .mockResolvedValueOnce(writtenOffUnit)
      .mockRejectedValueOnce(new Error('Second write-off failed'));

    const user = userEvent.setup();
    renderSection('units');

    await confirmWriteOff(user);
    await screen.findByText(refreshWarningForUnit(unit));

    expect(updateInventoryUnitStatus).toHaveBeenNthCalledWith(1, unit.id, {
      status: 'WRITTEN_OFF',
      note: labels.writeOffNote,
    });

    await confirmWriteOff(user);
    await screen.findByText(writeOffErrorForUnit(secondUnit));

    expect(screen.getByText(refreshWarningForUnit(unit))).toBeTruthy();
    expect(screen.queryByRole('status')).toBeNull();
    expect(updateInventoryUnitStatus).toHaveBeenCalledTimes(2);
    expect(updateInventoryUnitStatus).toHaveBeenNthCalledWith(
      2,
      secondUnit.id,
      {
        status: 'WRITTEN_OFF',
        note: labels.writeOffNote,
      },
    );
    expect(getInventoryUnits).toHaveBeenCalledTimes(2);
  });
});
