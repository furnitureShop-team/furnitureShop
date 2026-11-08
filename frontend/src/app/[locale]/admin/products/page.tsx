'use client';

import Image from 'next/image';
import { Link } from '@/i18n/navigation';
import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { PRODUCT_PLACEHOLDER } from '@/lib/product';
import { getCatalogMutationErrorMessage } from '@/lib/catalogMutationError';
import {
  deleteAdminProduct,
  getAdminProducts,
  restoreAdminProduct,
  type AdminProduct,
} from '@/lib/adminProductsApi';
import { useLocale } from 'next-intl';
import { formatCurrency } from '@/lib/format';

export default function AdminProductsPage() {
  const t = useTranslations('AdminProducts');
  const accessT = useTranslations('CatalogAccess');
  const locale = useLocale();

  const [products, setProducts] = useState<AdminProduct[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [processingId, setProcessingId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    getAdminProducts()
      .then((data) => {
        if (!cancelled) {
          setProducts(data);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError(t('loadError'));
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [t]);

  const loadProducts = async () => {
    setIsLoading(true);
    setError(null);

    try {
      const data = await getAdminProducts();
      setProducts(data);
    } catch {
      setError(t('loadError'));
    } finally {
      setIsLoading(false);
    }
  };

  const handleDelete = async (product: AdminProduct) => {
    const confirmed = window.confirm(
      t('deleteConfirm', {
        name: product.name,
      }),
    );

    if (!confirmed) {
      return;
    }

    setProcessingId(product.id);
    setError(null);

    try {
      await deleteAdminProduct(product.id);

      setProducts((current) =>
        current.map((item) =>
          item.id === product.id ? { ...item, isActive: false } : item,
        ),
      );
    } catch (requestError) {
      setError(
        getCatalogMutationErrorMessage(requestError, accessT, t('deleteError')),
      );
    } finally {
      setProcessingId(null);
    }
  };

  const handleRestore = async (product: AdminProduct) => {
    setProcessingId(product.id);
    setError(null);

    try {
      const restoredProduct = await restoreAdminProduct(product.id);
      setProducts((current) =>
        current.map((item) =>
          item.id === product.id ? restoredProduct : item,
        ),
      );
    } catch (requestError) {
      setError(
        getCatalogMutationErrorMessage(
          requestError,
          accessT,
          t('restoreError'),
        ),
      );
    } finally {
      setProcessingId(null);
    }
  };

  if (isLoading) {
    return (
      <div>
        <h1 className="text-3xl font-bold text-gray-900">{t('title')}</h1>

        <p className="mt-6 text-gray-600">{t('loading')}</p>
      </div>
    );
  }

  return (
    <div>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">{t('title')}</h1>

          <p className="mt-2 text-gray-600">{t('description')}</p>
        </div>
        <div className="flex gap-3">
          <Link
            href="/admin/products/new"
            className="rounded-xl bg-gray-300 px-4 py-2 text-sm font-medium text-dark"
          >
            {t('create')}
          </Link>

          <button
            type="button"
            onClick={() => void loadProducts()}
            className="rounded-xl border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700"
          >
            {t('refresh')}
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="mt-6 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {error}
        </div>
      )}

      {products.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-gray-200 bg-white p-8 text-center">
          <p className="text-gray-600">{t('empty')}</p>
        </div>
      ) : (
        <div className="mt-8 overflow-hidden rounded-2xl border border-gray-200 bg-white">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-wider text-gray-500">
                    {t('product')}
                  </th>

                  <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-wider text-gray-500">
                    {t('category')}
                  </th>

                  <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-wider text-gray-500">
                    {t('price')}
                  </th>

                  <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-wider text-gray-500">
                    {t('wholesalePrice')}
                  </th>

                  <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-wider text-gray-500">
                    {t('stock')}
                  </th>

                  <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-wider text-gray-500">
                    {t('labels')}
                  </th>

                  <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-wider text-gray-500">
                    {t('status')}
                  </th>

                  <th className="px-5 py-4 text-right text-xs font-semibold uppercase tracking-wider text-gray-500">
                    {t('actions')}
                  </th>
                </tr>
              </thead>

              <tbody className="divide-y divide-gray-200">
                {products.map((product) => (
                  <tr key={product.id} className="hover:bg-gray-50">
                    <td className="px-5 py-4">
                      <div className="flex min-w-56 items-center gap-3">
                        <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-lg bg-gray-100">
                          <Image
                            src={
                              product.images?.find(
                                (image) =>
                                  image.type === 'IMAGE' && image.isMain,
                              )?.url ??
                              product.images?.find(
                                (image) => image.type === 'IMAGE',
                              )?.url ??
                              PRODUCT_PLACEHOLDER
                            }
                            alt={product.name}
                            fill
                            sizes="56px"
                            unoptimized
                            className="object-cover"
                          />
                        </div>

                        <div className="min-w-0">
                          <p className="font-medium text-gray-900">
                            {product.name}
                          </p>

                          <p className="mt-1 text-xs text-gray-500">
                            {product.slug}
                          </p>
                        </div>
                      </div>
                    </td>

                    <td className="whitespace-nowrap px-5 py-4 text-sm text-gray-600">
                      {product.category?.name ?? product.categoryId}
                    </td>

                    <td className="whitespace-nowrap px-5 py-4">
                      <p className="font-semibold text-gray-900">
                        {formatCurrency(
                          product.price,
                          product.currency,
                          locale,
                        )}
                      </p>

                      {product.oldPrice && (
                        <p className="mt-1 text-xs text-gray-400 line-through">
                          {formatCurrency(
                            product.oldPrice,
                            product.currency,
                            locale,
                          )}
                        </p>
                      )}
                    </td>

                    <td className="whitespace-nowrap px-5 py-4">
                      {product.wholesalePrice !== null
                        ? formatCurrency(
                            product.wholesalePrice,
                            product.currency,
                            locale,
                          )
                        : '—'}
                    </td>

                    <td className="whitespace-nowrap px-5 py-4">
                      <span
                        className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${
                          product.stock > 0
                            ? 'bg-green-50 text-green-700'
                            : 'bg-red-50 text-red-700'
                        }`}
                      >
                        {product.stock}
                      </span>
                    </td>

                    <td className="px-5 py-4">
                      <div className="flex flex-wrap gap-1">
                        {product.isNew && (
                          <span className="rounded-full bg-blue-50 px-2 py-1 text-xs font-medium text-blue-700">
                            {t('newLabel')}
                          </span>
                        )}

                        {product.isHit && (
                          <span className="rounded-full bg-amber-50 px-2 py-1 text-xs font-medium text-amber-700">
                            {t('hitLabel')}
                          </span>
                        )}

                        {product.isSale && (
                          <span className="rounded-full bg-red-50 px-2 py-1 text-xs font-medium text-red-700">
                            {t('saleLabel')}
                          </span>
                        )}

                        {!product.isNew &&
                          !product.isHit &&
                          !product.isSale && (
                            <span className="text-xs text-gray-400">—</span>
                          )}
                      </div>
                    </td>

                    <td className="whitespace-nowrap px-5 py-4">
                      <span
                        className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${product.isActive ? 'bg-green-50 text-green-700' : 'bg-gray-100 text-gray-600'}`}
                      >
                        {product.isActive ? t('active') : t('inactive')}
                      </span>
                    </td>

                    <td className="whitespace-nowrap px-5 py-4 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <Link
                          href={`/admin/products/${product.id}/edit`}
                          aria-label={t('edit')}
                          title={t('edit')}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-gray-600 transition hover:bg-gray-100 hover:text-gray-900"
                        >
                          <svg
                            aria-hidden="true"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.8"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            className="h-5 w-5"
                          >
                            <path d="M12 20h9" />
                            <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L8 18l-4 1 1-4Z" />
                          </svg>
                        </Link>
                        {product.isActive ? (
                          <button
                            type="button"
                            disabled={processingId === product.id}
                            onClick={() => void handleDelete(product)}
                            aria-label={
                              processingId === product.id
                                ? t('deleting')
                                : t('delete')
                            }
                            title={
                              processingId === product.id
                                ? t('deleting')
                                : t('delete')
                            }
                            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-red-600 transition hover:bg-red-50 disabled:cursor-wait disabled:opacity-50"
                          >
                            <svg
                              aria-hidden="true"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="1.8"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              className="h-5 w-5"
                            >
                              <path d="M3 6h18" />
                              <path d="M8 6V4h8v2" />
                              <path d="m19 6-1 14H6L5 6" />
                              <path d="M10 11v5M14 11v5" />
                            </svg>
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={processingId === product.id}
                            onClick={() => void handleRestore(product)}
                            className="rounded-lg px-3 py-2 text-sm font-medium text-green-700 transition hover:bg-green-50 disabled:cursor-wait disabled:opacity-50"
                          >
                            {processingId === product.id
                              ? t('restoring')
                              : t('restore')}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
