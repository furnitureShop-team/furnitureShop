import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createAdminProduct,
  getAdminProductCharacteristics,
  updateAdminProduct,
  type AdminProduct,
} from '@/lib/adminProductsApi';
import { getAdminCategories } from '@/lib/adminCategoriesApi';
import AdminProductForm from '@/widgets/AdminProductForm/AdminProductForm';
import enMessages from '../src/messages/en.json';

const mocks = vi.hoisted(() => ({
  routerPush: vi.fn(),
}));

vi.mock('@/i18n/navigation', () => ({
  useRouter: () => ({
    push: mocks.routerPush,
  }),
}));

vi.mock('@/lib/adminProductsApi', () => ({
  createAdminProduct: vi.fn(),
  getAdminProductCharacteristics: vi.fn(),
  updateAdminProduct: vi.fn(),
}));

vi.mock('@/lib/adminCategoriesApi', () => ({
  getAdminCategories: vi.fn(),
}));

const category = {
  id: 'category-1',
  name: 'Living room',
  slug: 'living-room',
  parentId: null,
  children: [],
};

const existingProduct: AdminProduct = {
  id: 'product-1',
  name: 'Existing sofa',
  nameKy: null,
  nameEn: null,
  slug: 'existing-sofa',
  description: 'Product description',
  descriptionKy: null,
  descriptionEn: null,
  characteristics: {
    material: 'Walnut custom',
    assemblyRequired: false,
    legacyColor: 'Dark brown',
    manufacturerCode: 'ABC-123',
  },
  price: '32000',
  oldPrice: null,
  wholesalePrice: null,
  currency: 'KGS',
  stock: 8,
  inventoryManaged: false,
  isActive: true,
  isNew: false,
  isHit: false,
  isSale: false,
  categoryId: 'category-1',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

const defaultOptions = {
  material: ['Oak', 'Pine'],
  assemblyRequired: [false, true],
};

function renderForm(product?: AdminProduct) {
  render(
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <AdminProductForm product={product} />
    </NextIntlClientProvider>,
  );
}

async function selectCustomOption(
  user: ReturnType<typeof userEvent.setup>,
  fieldName: string,
  optionName: string,
) {
  await user.click(screen.getByRole('combobox', { name: fieldName }));
  await user.click(await screen.findByRole('option', { name: optionName }));
}

async function fillRequiredFields(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText('Name'), 'New sofa');
  await user.type(screen.getByLabelText('Slug'), 'new-sofa');
  await user.type(screen.getByLabelText('Price'), '32000');
  await selectCustomOption(user, 'Category', 'Living room');
}

describe('AdminProductForm characteristics', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    vi.mocked(getAdminCategories).mockResolvedValue([category]);

    vi.mocked(getAdminProductCharacteristics).mockResolvedValue(defaultOptions);

    vi.mocked(createAdminProduct).mockResolvedValue(existingProduct);

    vi.mocked(updateAdminProduct).mockResolvedValue(existingProduct);
  });

  afterEach(() => {
    cleanup();
  });

  it('creates a product with selected material and false assemblyRequired', async () => {
    const user = userEvent.setup();

    renderForm();

    await fillRequiredFields(user);

    await selectCustomOption(user, 'Material', 'Oak');
    await selectCustomOption(user, 'Assembly required', 'No');

    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(createAdminProduct).toHaveBeenCalledOnce();
    });

    expect(createAdminProduct).toHaveBeenCalledWith(
      expect.objectContaining({
        characteristics: {
          material: 'Oak',
          assemblyRequired: false,
        },
      }),
    );
  });

  it('preserves existing values and legacy keys when editing a product', async () => {
    const user = userEvent.setup();

    renderForm(existingProduct);

    const materialSelect = screen.getByRole('combobox', { name: 'Material' });
    const assemblySelect = screen.getByRole('combobox', {
      name: 'Assembly required',
    });

    expect(materialSelect.textContent ?? '').toContain('Walnut custom');
    expect(assemblySelect.textContent ?? '').toContain(
      enMessages.AdminProducts.no,
    );

    await selectCustomOption(user, 'Material', 'Oak');

    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(updateAdminProduct).toHaveBeenCalledOnce();
    });

    expect(updateAdminProduct).toHaveBeenCalledWith(
      'product-1',
      expect.objectContaining({
        characteristics: {
          material: 'Oak',
          assemblyRequired: false,
          legacyColor: 'Dark brown',
          manufacturerCode: 'ABC-123',
        },
      }),
    );
  });

  it('removes assemblyRequired when Not specified is selected', async () => {
    const user = userEvent.setup();

    renderForm(existingProduct);

    await selectCustomOption(user, 'Assembly required', 'Not specified');

    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(updateAdminProduct).toHaveBeenCalledOnce();
    });

    expect(updateAdminProduct).toHaveBeenCalledWith(
      'product-1',
      expect.objectContaining({
        characteristics: {
          material: 'Walnut custom',
          legacyColor: 'Dark brown',
          manufacturerCode: 'ABC-123',
        },
      }),
    );
  });

  it('preserves existing characteristics when options fail to load', async () => {
    const user = userEvent.setup();

    vi.mocked(getAdminProductCharacteristics).mockRejectedValueOnce(
      new Error('Network error'),
    );

    renderForm(existingProduct);

    expect(
      await screen.findByText(
        enMessages.AdminProducts.characteristicsLoadError,
      ),
    ).toBeDefined();

    const materialSelect = screen.getByRole('combobox', { name: 'Material' });

    expect(materialSelect.textContent ?? '').toContain('Walnut custom');

    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(updateAdminProduct).toHaveBeenCalledOnce();
    });

    expect(updateAdminProduct).toHaveBeenCalledWith(
      'product-1',
      expect.objectContaining({
        characteristics: {
          material: 'Walnut custom',
          assemblyRequired: false,
          legacyColor: 'Dark brown',
          manufacturerCode: 'ABC-123',
        },
      }),
    );
  });

  it('shows an empty state when the catalog has no material options', async () => {
    vi.mocked(getAdminProductCharacteristics).mockResolvedValueOnce({
      material: [],
      assemblyRequired: [],
    });

    renderForm();

    expect(
      await screen.findByText(enMessages.AdminProducts.characteristicsEmpty),
    ).toBeDefined();
  });
});
