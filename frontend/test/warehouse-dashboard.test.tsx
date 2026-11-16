import type { AnchorHTMLAttributes } from 'react';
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
import WarehouseDashboard from '@/components/Warehouse/WarehouseDashboard';
import {
  getInventoryUnits,
  getStockMovements,
  getWarehouseProducts,
  getWarehouses,
  receiveInventory,
  transferInventoryUnits,
  updateInventoryUnitStatus,
} from '@/lib/warehouseApi';

afterEach(() => cleanup());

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

const mainWarehouse = {
  id: 'main',
  code: 'MAIN',
  name: 'Main warehouse',
  address: null,
  isPrimary: true,
  isActive: true,
};
const overflowWarehouse = {
  id: 'overflow',
  code: 'OVERFLOW',
  name: 'Overflow warehouse',
  address: null,
  isPrimary: false,
  isActive: true,
};
const chair = { id: 'chair', name: 'Chair A', isActive: true };
const table = { id: 'table', name: 'Table B', isActive: true };
const sofa = { id: 'sofa', name: 'Sofa C', isActive: true };
const emptyPage = {
  data: [],
  total: 0,
  page: 1,
  limit: 25,
  totalPages: 0,
};

function renderReceivePage() {
  return render(
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <WarehouseDashboard section="receive" />
    </NextIntlClientProvider>,
  );
}

async function refreshProductSelector(
  selector: HTMLElement,
  productName: string,
) {
  const user = userEvent.setup();
  await user.click(selector);
  const options = await screen.findByRole('listbox');
  await user.click(within(options).getByRole('option', { name: productName }));
}

describe('warehouse dashboard refresh behavior', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Element.prototype.scrollIntoView = vi.fn();

    vi.mocked(getWarehouses).mockResolvedValue([
      mainWarehouse,
      overflowWarehouse,
    ]);
    vi.mocked(getWarehouseProducts).mockResolvedValue([chair, table]);
    vi.mocked(getInventoryUnits).mockResolvedValue(emptyPage);
    vi.mocked(getStockMovements).mockResolvedValue(emptyPage);
    vi.mocked(receiveInventory).mockResolvedValue({ received: 12 });
    vi.mocked(transferInventoryUnits).mockResolvedValue({
      transferred: 1,
      destinationWarehouse: overflowWarehouse,
    });
    vi.mocked(updateInventoryUnitStatus).mockResolvedValue({} as never);
  });

  it('clears a product removed by refresh and requires a new choice before receiving', async () => {
    vi.mocked(getWarehouseProducts)
      .mockResolvedValueOnce([chair, table])
      .mockResolvedValueOnce([table, sofa])
      .mockResolvedValue([table, sofa]);

    const user = userEvent.setup();
    renderReceivePage();

    const productSelectors = await screen.findAllByRole('combobox', {
      name: 'Product',
    });
    await waitFor(() => {
      expect(productSelectors[0].textContent).toContain('Chair A');
    });

    const quantity = screen.getAllByRole('spinbutton', {
      name: 'Quantity',
    })[0];
    await user.clear(quantity);
    await user.type(quantity, '12');
    await user.click(screen.getByRole('button', { name: 'Refresh' }));

    await waitFor(() => {
      expect(productSelectors[0].textContent).toBe('');
      expect(productSelectors[1].textContent).toBe('');
    });
    expect(quantity).toHaveProperty('value', '12');
    expect(
      screen.getByRole('button', { name: 'Receive stock' }),
    ).toHaveProperty('disabled', true);
    expect(screen.getByRole('button', { name: 'Transfer' })).toHaveProperty(
      'disabled',
      true,
    );

    await refreshProductSelector(productSelectors[0], 'Table B');
    expect(
      screen.getByRole('button', { name: 'Receive stock' }),
    ).toHaveProperty('disabled', false);
    await user.click(screen.getByRole('button', { name: 'Receive stock' }));

    await waitFor(() => {
      expect(receiveInventory).toHaveBeenCalledWith({
        productId: 'table',
        warehouseId: 'main',
        quantity: 12,
      });
    });
  });

  it('clears a receive warehouse and transfer source removed by refresh', async () => {
    vi.mocked(getWarehouses)
      .mockResolvedValueOnce([mainWarehouse, overflowWarehouse])
      .mockResolvedValueOnce([overflowWarehouse]);

    const user = userEvent.setup();
    renderReceivePage();

    const receiveWarehouse = await screen.findByRole('combobox', {
      name: 'Warehouse',
    });
    const sourceWarehouse = screen.getByRole('combobox', {
      name: 'Source warehouse',
    });
    await waitFor(() => {
      expect(receiveWarehouse.textContent).toContain('Main warehouse');
      expect(sourceWarehouse.textContent).toContain('Main warehouse');
    });

    await user.click(screen.getByRole('button', { name: 'Refresh' }));

    await waitFor(() => {
      expect(receiveWarehouse.textContent).toBe('');
      expect(sourceWarehouse.textContent).toBe('');
    });
    expect(
      screen.getByRole('button', { name: 'Receive stock' }),
    ).toHaveProperty('disabled', true);
    expect(screen.getByRole('button', { name: 'Transfer' })).toHaveProperty(
      'disabled',
      true,
    );
  });

  it('clears a transfer destination removed by refresh', async () => {
    vi.mocked(getWarehouses)
      .mockResolvedValueOnce([mainWarehouse, overflowWarehouse])
      .mockResolvedValueOnce([mainWarehouse]);

    const user = userEvent.setup();
    renderReceivePage();

    const destinationWarehouse = await screen.findByRole('combobox', {
      name: 'Destination warehouse',
    });
    await waitFor(() => {
      expect(destinationWarehouse.textContent).toContain('Overflow warehouse');
    });

    await user.click(screen.getByRole('button', { name: 'Refresh' }));

    await waitFor(() => {
      expect(destinationWarehouse.textContent).toBe('');
    });
    expect(screen.getByRole('button', { name: 'Transfer' })).toHaveProperty(
      'disabled',
      true,
    );
  });

  it('clears a stale load error after retry and preserves the successful operation notice', async () => {
    vi.mocked(getWarehouseProducts)
      .mockResolvedValueOnce([chair, table])
      .mockRejectedValueOnce(new Error('refresh failed'))
      .mockResolvedValue([chair, table]);

    vi.mocked(receiveInventory).mockResolvedValue({ received: 1 });

    const user = userEvent.setup();
    renderReceivePage();

    await screen.findAllByRole('combobox', { name: 'Product' });
    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: 'Receive stock' }),
      ).toHaveProperty('disabled', false);
    });
    await user.click(screen.getByRole('button', { name: 'Receive stock' }));

    expect((await screen.findByRole('alert')).textContent).toContain(
      'Failed to load warehouse data',
    );
    expect(screen.getByRole('status').textContent).toContain(
      'Units received: 1',
    );

    await user.click(screen.getByRole('button', { name: 'Refresh' }));

    await waitFor(() => {
      expect(screen.queryByRole('alert')).toBeNull();
    });
    expect(screen.getByRole('status').textContent).toContain(
      'Units received: 1',
    );
  });
});
