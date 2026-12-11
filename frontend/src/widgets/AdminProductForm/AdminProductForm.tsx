'use client';

import axios from 'axios';
import { type SubmitEvent, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from '@/i18n/navigation';
import {
  createAdminProduct,
  getAdminProductCharacteristics,
  updateAdminProduct,
  type AdminProduct,
  type AdminProductCharacteristicsOptions,
  type AdminProductPayload,
} from '@/lib/adminProductsApi';
import {
  getAdminCategories,
  type AdminCategory,
} from '@/lib/adminCategoriesApi';
import { getCatalogMutationErrorMessage } from '@/lib/catalogMutationError';
import { CustomSelect } from '@/components/CustomSelect';

interface AdminProductFormProps {
  product?: AdminProduct;
}

interface FormState {
  name: string;
  nameKy: string;
  nameEn: string;
  slug: string;
  description: string;
  descriptionKy: string;
  descriptionEn: string;
  price: string;
  oldPrice: string;
  wholesalePrice: string;
  currency: string;
  stock: string;
  categoryId: string;
  isNew: boolean;
  isHit: boolean;
  isSale: boolean;
}

const flattenCategories = (
  categories: AdminCategory[],
  level = 0,
  seen = new Set<string>(),
): Array<AdminCategory & { level: number }> => {
  const result: Array<AdminCategory & { level: number }> = [];

  for (const category of categories) {
    if (seen.has(category.id)) {
      continue;
    }

    seen.add(category.id);

    result.push({
      ...category,
      level,
    });

    result.push(...flattenCategories(category.children ?? [], level + 1, seen));
  }

  return result;
};

const getApiError = (error: unknown) => {
  if (axios.isAxiosError<{ message?: string | string[] }>(error)) {
    const message = error.response?.data?.message;

    if (Array.isArray(message)) {
      return message.join(', ');
    }

    if (typeof message === 'string') {
      return message;
    }
  }

  return null;
};

export default function AdminProductForm({ product }: AdminProductFormProps) {
  const t = useTranslations('AdminProducts');
  const productT = useTranslations('ProductDetails');
  const accessT = useTranslations('CatalogAccess');

  const router = useRouter();

  const [categories, setCategories] = useState<AdminCategory[]>([]);
  const [categoriesLoading, setCategoriesLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wholesalePriceTouched, setWholesalePriceTouched] = useState(false);
  const [stockTouched, setStockTouched] = useState(false);

  const [material, setMaterial] = useState(() =>
    typeof product?.characteristics?.material === 'string'
      ? product.characteristics.material
      : '',
  );

  const [assemblyRequired, setAssemblyRequired] = useState(() => {
    const value = product?.characteristics?.assemblyRequired;

    return typeof value === 'boolean' ? String(value) : '';
  });

  const [characteristicsOptions, setCharacteristicsOptions] =
    useState<AdminProductCharacteristicsOptions>({
      material: [],
      assemblyRequired: [],
    });

  const [characteristicsLoading, setCharacteristicsLoading] = useState(true);
  const [characteristicsLoadError, setCharacteristicsLoadError] =
    useState(false);

  const [form, setForm] = useState<FormState>(() => ({
    name: product?.name ?? '',
    nameKy: product?.nameKy ?? '',
    nameEn: product?.nameEn ?? '',
    slug: product?.slug ?? '',
    description: product?.description ?? '',
    descriptionKy: product?.descriptionKy ?? '',
    descriptionEn: product?.descriptionEn ?? '',
    price: product?.price?.toString() ?? '',
    oldPrice: product?.oldPrice?.toString() ?? '',
    wholesalePrice: product?.wholesalePrice?.toString() ?? '',
    currency: product?.currency ?? 'KGS',
    stock: product?.stock?.toString() ?? '0',
    categoryId: product?.categoryId ?? '',
    isNew: product?.isNew ?? false,
    isHit: product?.isHit ?? false,
    isSale: product?.isSale ?? false,
  }));

  useEffect(() => {
    let cancelled = false;

    getAdminCategories()
      .then((data) => {
        if (!cancelled) {
          setCategories(data);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError(t('categoriesLoadError'));
        }
      })
      .finally(() => {
        if (!cancelled) {
          setCategoriesLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [t]);

  useEffect(() => {
    let cancelled = false;

    getAdminProductCharacteristics()
      .then((data) => {
        if (!cancelled) {
          setCharacteristicsOptions(data);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setCharacteristicsLoadError(true);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setCharacteristicsLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const updateField = <K extends keyof FormState>(
    field: K,
    value: FormState[K],
  ) => {
    setForm((current) => ({
      ...current,
      [field]: value,
    }));
  };

  const handleSubmit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();

    setError(null);

    if (!form.categoryId) {
      setError(t('selectCategory'));
      return;
    }

    const existingCharacteristics = product?.characteristics;

    const characteristics: Record<string, unknown> =
      existingCharacteristics &&
      typeof existingCharacteristics === 'object' &&
      !Array.isArray(existingCharacteristics)
        ? { ...existingCharacteristics }
        : {};

    if (material.trim()) {
      characteristics.material = material.trim();
    } else if (typeof characteristics.material === 'string') {
      delete characteristics.material;
    }

    if (assemblyRequired === 'true') {
      characteristics.assemblyRequired = true;
    } else if (assemblyRequired === 'false') {
      characteristics.assemblyRequired = false;
    } else if (typeof characteristics.assemblyRequired === 'boolean') {
      delete characteristics.assemblyRequired;
    }

    const wholesalePricePayload = product
      ? wholesalePriceTouched
        ? {
            wholesalePrice: form.wholesalePrice.trim()
              ? Number(form.wholesalePrice)
              : null,
          }
        : {}
      : form.wholesalePrice.trim()
        ? { wholesalePrice: Number(form.wholesalePrice) }
        : {};

    const payload: Omit<AdminProductPayload, 'stock'> = {
      name: form.name.trim(),
      nameKy: form.nameKy.trim() || null,
      nameEn: form.nameEn.trim() || null,
      slug: form.slug.trim(),
      description: form.description.trim(),
      descriptionKy: form.descriptionKy.trim() || null,
      descriptionEn: form.descriptionEn.trim() || null,
      price: Number(form.price),
      oldPrice: form.oldPrice ? Number(form.oldPrice) : null,
      ...wholesalePricePayload,
      currency: form.currency.trim() || 'KGS',
      characteristics,
      categoryId: form.categoryId,
      isNew: form.isNew,
      isHit: form.isHit,
      isSale: form.isSale,
    };

    setIsSubmitting(true);

    try {
      if (product) {
        const stockPayload =
          stockTouched &&
          !product.inventoryManaged &&
          Number(form.stock) !== product.stock
            ? { stock: Number(form.stock) }
            : {};

        await updateAdminProduct(product.id, {
          ...payload,
          ...stockPayload,
        });
      } else {
        await createAdminProduct({
          ...payload,
          stock: Number(form.stock),
        });
      }

      router.push('/admin/products');
    } catch (requestError) {
      setError(
        getCatalogMutationErrorMessage(
          requestError,
          accessT,
          getApiError(requestError) ?? t('saveError'),
        ),
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const flatCategories = flattenCategories(categories);

  const materialOptions = Array.from(
    new Set([
      ...characteristicsOptions.material,
      ...(typeof product?.characteristics?.material === 'string' &&
      product.characteristics.material.trim()
        ? [product.characteristics.material]
        : []),
      ...(material.trim() ? [material] : []),
    ]),
  ).sort((a, b) => a.localeCompare(b));

  const assemblyRequiredOptions = Array.from(
    new Set([...characteristicsOptions.assemblyRequired, true, false]),
  ).sort((a, b) => Number(a) - Number(b));

  return (
    <form onSubmit={handleSubmit} className="max-w-4xl space-y-8">
      {error && (
        <div
          role="alert"
          className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {error}
        </div>
      )}

      <section className="rounded-2xl border border-gray-200 bg-white p-6">
        <h2 className="text-lg font-semibold text-gray-900">
          {t('basicInformation')}
        </h2>

        <div className="mt-6 grid gap-5 sm:grid-cols-2">
          <label className="block">
            <span className="mb-2 block text-sm font-medium text-gray-700">
              {t('name')}
            </span>

            <input
              required
              maxLength={255}
              value={form.name}
              onChange={(event) => updateField('name', event.target.value)}
              className="w-full rounded-xl border border-gray-300 px-4 py-3 outline-none focus:border-gray-900"
            />
          </label>

          {(['nameKy', 'nameEn'] as const).map((field) => (
            <label key={field} className="block">
              <span className="mb-2 block text-sm font-medium text-gray-700">
                {t(field)}
              </span>
              <input
                maxLength={255}
                value={form[field]}
                onChange={(event) => updateField(field, event.target.value)}
                className="w-full rounded-xl border border-gray-300 px-4 py-3 outline-none focus:border-gray-900"
              />
            </label>
          ))}

          <label className="block">
            <span className="mb-2 block text-sm font-medium text-gray-700">
              {t('slug')}
            </span>

            <input
              required
              maxLength={255}
              value={form.slug}
              onChange={(event) => updateField('slug', event.target.value)}
              className="w-full rounded-xl border border-gray-300 px-4 py-3 outline-none focus:border-gray-900"
            />
          </label>

          <label className="block sm:col-span-2">
            <span className="mb-2 block text-sm font-medium text-gray-700">
              {t('descriptionField')}
            </span>

            <textarea
              rows={5}
              value={form.description}
              onChange={(event) =>
                updateField('description', event.target.value)
              }
              className="w-full rounded-xl border border-gray-300 px-4 py-3 outline-none focus:border-gray-900"
            />
          </label>

          {(['descriptionKy', 'descriptionEn'] as const).map((field) => (
            <label key={field} className="block sm:col-span-2">
              <span className="mb-2 block text-sm font-medium text-gray-700">
                {t(field)}
              </span>
              <textarea
                rows={4}
                value={form[field]}
                onChange={(event) => updateField(field, event.target.value)}
                className="w-full rounded-xl border border-gray-300 px-4 py-3 outline-none focus:border-gray-900"
              />
            </label>
          ))}

          <label className="block sm:col-span-2">
            <span className="mb-2 block text-sm font-medium text-gray-700">
              {t('category')}
            </span>

            <CustomSelect
              value={form.categoryId}
              ariaLabel={t('category')}
              disabled={categoriesLoading}
              required
              options={[
                {
                  value: '',
                  label: categoriesLoading
                    ? t('categoriesLoading')
                    : t('selectCategory'),
                },
                ...flatCategories.map((category) => ({
                  value: category.id,
                  label: `${'- '.repeat(category.level)}${category.name}`,
                })),
              ]}
              onChange={(value) => updateField('categoryId', value)}
              buttonClassName="w-full rounded-xl border border-gray-300 bg-white px-4 py-3 outline-none focus:border-gray-900"
            />
          </label>
        </div>
      </section>

      <section className="rounded-2xl border border-gray-200 bg-white p-6">
        <h2 className="text-lg font-semibold text-gray-900">
          {t('pricingAndStock')}
        </h2>

        <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          <label>
            <span className="mb-2 block text-sm font-medium text-gray-700">
              {t('price')}
            </span>

            <input
              required
              type="number"
              min="0"
              step="0.01"
              value={form.price}
              onChange={(event) => updateField('price', event.target.value)}
              className="w-full rounded-xl border border-gray-300 px-4 py-3"
            />
          </label>

          <label>
            <span className="mb-2 block text-sm font-medium text-gray-700">
              {t('oldPrice')}
            </span>

            <input
              type="number"
              min="0"
              step="0.01"
              value={form.oldPrice}
              onChange={(event) => updateField('oldPrice', event.target.value)}
              className="w-full rounded-xl border border-gray-300 px-4 py-3"
            />
          </label>

          <label>
            <span className="mb-2 block text-sm font-medium text-gray-700">
              {t('wholesalePrice')}
            </span>

            <input
              type="number"
              min="0"
              step="0.01"
              value={form.wholesalePrice}
              onChange={(event) => {
                setWholesalePriceTouched(true);
                updateField('wholesalePrice', event.target.value);
              }}
              className="w-full rounded-xl border border-gray-300 px-4 py-3"
            />
          </label>

          <div>
            <label
              htmlFor="product-stock"
              className="mb-2 block text-sm font-medium text-gray-700"
            >
              {t('stock')}
            </label>

            <input
              id="product-stock"
              required
              type="number"
              min="0"
              step="1"
              disabled={product?.inventoryManaged === true}
              aria-describedby={
                product?.inventoryManaged ? 'managed-stock-hint' : undefined
              }
              value={form.stock}
              onChange={(event) => {
                setStockTouched(true);
                updateField('stock', event.target.value);
              }}
              className="w-full rounded-xl border border-gray-300 px-4 py-3 disabled:cursor-not-allowed disabled:bg-gray-100 disabled:text-gray-500"
            />

            {product?.inventoryManaged && (
              <p id="managed-stock-hint" className="mt-2 text-xs text-gray-500">
                {t('inventoryManagedStockHint')}
              </p>
            )}
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-gray-200 bg-white p-6">
        <h2 className="text-lg font-semibold text-gray-900">
          {t('characteristics')}
        </h2>

        {characteristicsLoading && (
          <p
            role="status"
            aria-live="polite"
            className="mt-4 text-sm text-gray-500"
          >
            {t('characteristicsLoading')}
          </p>
        )}

        {characteristicsLoadError && (
          <p
            role="alert"
            className="mt-4 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800"
          >
            {t('characteristicsLoadError')}
          </p>
        )}

        {!characteristicsLoading &&
          !characteristicsLoadError &&
          characteristicsOptions.material.length === 0 &&
          materialOptions.length === 0 && (
            <p role="status" className="mt-4 text-sm text-gray-500">
              {t('characteristicsEmpty')}
            </p>
          )}

        <div className="mt-6 grid gap-5 sm:grid-cols-2">
          <label className="block">
            <span className="mb-2 block text-sm font-medium text-gray-700">
              {t('material')}
            </span>

            <CustomSelect
              value={material}
              ariaLabel={t('material')}
              disabled={characteristicsLoading}
              options={[
                { value: '', label: t('notSpecified') },
                ...materialOptions.map((option) => ({
                  value: option,
                  label: option,
                })),
              ]}
              onChange={setMaterial}
              buttonClassName="w-full rounded-xl border border-gray-300 bg-white px-4 py-3 outline-none focus:border-gray-900 disabled:cursor-not-allowed disabled:bg-gray-100"
            />
          </label>

          <label className="block">
            <span className="mb-2 block text-sm font-medium text-gray-700">
              {t('assemblyRequired')}
            </span>

            <CustomSelect
              value={assemblyRequired}
              ariaLabel={t('assemblyRequired')}
              disabled={characteristicsLoading}
              options={[
                { value: '', label: t('notSpecified') },
                ...assemblyRequiredOptions.map((option) => ({
                  value: String(option),
                  label: option ? t('yes') : t('no'),
                })),
              ]}
              onChange={setAssemblyRequired}
              buttonClassName="w-full rounded-xl border border-gray-300 bg-white px-4 py-3 outline-none focus:border-gray-900 disabled:cursor-not-allowed disabled:bg-gray-100"
            />
          </label>
        </div>
      </section>

      <section className="flex flex-wrap gap-6 rounded-2xl border border-gray-200 bg-white p-6">
        {(
          [
            ['isNew', productT('new')],
            ['isHit', productT('hit')],
            ['isSale', productT('sale')],
          ] as const
        ).map(([field, label]) => (
          <label key={field} className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={form[field]}
              onChange={(event) => updateField(field, event.target.checked)}
              className="size-4"
            />

            <span className="text-sm font-medium text-gray-700">{label}</span>
          </label>
        ))}
      </section>

      <div className="flex gap-3">
        <button
          type="submit"
          disabled={isSubmitting || categoriesLoading}
          className="rounded-xl bg-gray-900 px-6 py-3 font-semibold text-white disabled:opacity-50"
        >
          {isSubmitting ? t('saving') : t('save')}
        </button>

        <button
          type="button"
          onClick={() => router.push('/admin/products')}
          className="rounded-xl border border-gray-300 bg-white px-6 py-3 font-semibold text-gray-700"
        >
          {t('cancel')}
        </button>
      </div>
    </form>
  );
}
