'use client';

import Image from 'next/image';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Link, useRouter } from '@/i18n/navigation';
import {
  deleteAdminProduct,
  getAdminProducts,
  restoreAdminProduct,
  type AdminProduct,
  type AdminProductsPageResponse,
} from '@/lib/adminProductsApi';
import {
  buildAdminProductsHref,
  changeAdminProductsQuery,
  getValidAdminProductsPage,
  readAdminProductsQuery,
  type AdminProductsQuery,
  type AdminProductsStatus,
} from '@/lib/adminProductsQuery';
import { getCatalogMutationErrorMessage } from '@/lib/catalogMutationError';
import { formatCurrency } from '@/lib/format';
import { PRODUCT_PLACEHOLDER } from '@/lib/product';

type ProductsLoadResult = {
  key: string;
  data: AdminProductsPageResponse | null;
  error: string | null;
};

const pageSizes = [10, 25, 50, 100];

export default function AdminProductsPage() {
  const t = useTranslations('AdminProducts');

  return (
    <Suspense fallback={<p role="status">{t('loading')}</p>}>
      <AdminProductsList />
    </Suspense>
  );
}

function AdminProductsList() {
  const t = useTranslations('AdminProducts');
  const accessT = useTranslations('CatalogAccess');
  const locale = useLocale();
  const router = useRouter();
  const searchParams = useSearchParams();

  const query = readAdminProductsQuery(searchParams.toString());
  const { page, limit, status } = query;

  const [refreshVersion, setRefreshVersion] = useState(0);
  const [loadResult, setLoadResult] = useState<ProductsLoadResult | null>(null);
  const [mutationError, setMutationError] = useState<string | null>(null);
  const [processingId, setProcessingId] = useState<string | null>(null);

  const requestKey = `${page}:${limit}:${status}:${refreshVersion}`;
  const currentResult = loadResult?.key === requestKey ? loadResult : null;
  const result = currentResult?.data;
  const products = result?.data ?? [];
  const isLoading = currentResult === null;
  const loadError = currentResult?.error;
  const availablePageSizes = pageSizes.includes(limit)
    ? pageSizes
    : [...pageSizes, limit].sort((a, b) => a - b);

  useEffect(() => {
    const controller = new AbortController();

    void getAdminProducts({ page, limit, status }, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;

        const validPage = getValidAdminProductsPage(page, data.totalPages);

        if (validPage !== page) {
          router.replace(
            buildAdminProductsHref({ page: validPage, limit, status }),
            { scroll: false },
          );
          return;
        }

        setLoadResult({ key: requestKey, data, error: null });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;

        setLoadResult({
          key: requestKey,
          data: null,
          error: getCatalogMutationErrorMessage(error, accessT, t('loadError')),
        });
      });

    return () => controller.abort();
  }, [page, limit, status, requestKey, router, t, accessT]);

  const navigate = (update: Partial<AdminProductsQuery>) => {
    setMutationError(null);

    router.push(
      buildAdminProductsHref(changeAdminProductsQuery(query, update)),
      { scroll: false },
    );
  };

  const loadProducts = () => {
    setMutationError(null);
    setRefreshVersion((version) => version + 1);
  };

  const changeProductStatus = async (
    product: AdminProduct,
    nextActive: boolean,
  ) => {
    if (
      !nextActive &&
      !window.confirm(t('deleteConfirm', { name: product.name }))
    ) {
      return;
    }

    setProcessingId(product.id);
    setMutationError(null);

    try {
      if (nextActive) {
        await restoreAdminProduct(product.id);
      } else {
        await deleteAdminProduct(product.id);
      }

      loadProducts();
    } catch (error) {
      setMutationError(
        getCatalogMutationErrorMessage(
          error,
          accessT,
          t(nextActive ? 'restoreError' : 'deleteError'),
        ),
      );
    } finally {
      setProcessingId(null);
    }
  };

  const handleDelete = (product: AdminProduct) =>
    changeProductStatus(product, false);

  const handleRestore = (product: AdminProduct) =>
    changeProductStatus(product, true);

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
            onClick={loadProducts}
            disabled={processingId !== null}
            className="rounded-xl border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700"
          >
            {t('refresh')}
          </button>
        </div>
      </div>

      <div className="mt-6 flex flex-wrap items-end gap-4">
        <label className="flex flex-col gap-1 text-sm text-gray-700">
          {t('status')}
          <select
            value={status}
            disabled={processingId !== null}
            onChange={(event) =>
              navigate({ status: event.target.value as AdminProductsStatus })
            }
            className="rounded-lg border border-gray-300 bg-white px-3 py-2"
          >
            <option value="all">{t('allStatuses')}</option>
            <option value="active">{t('active')}</option>
            <option value="inactive">{t('inactive')}</option>
          </select>
        </label>

        <label className="flex flex-col gap-1 text-sm text-gray-700">
          {t('pageSize')}
          <select
            value={limit}
            disabled={processingId !== null}
            onChange={(event) =>
              navigate({ limit: Number(event.target.value) })
            }
            className="rounded-lg border border-gray-300 bg-white px-3 py-2"
          >
            {availablePageSizes.map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </select>
        </label>

        {result && (
          <p role="status" className="pb-2 text-sm text-gray-600">
            {t('totalProducts', { count: result.total })}
          </p>
        )}
      </div>

      {mutationError && (
        <p role="alert" className="mt-6 rounded-xl bg-red-50 p-4 text-red-700">
          {mutationError}
        </p>
      )}

      {loadError && (
        <div className="mt-6 rounded-xl bg-red-50 p-4 text-red-700">
          <p role="alert">{loadError}</p>
          <button
            type="button"
            onClick={loadProducts}
            className="mt-2 rounded-lg border border-red-300 px-3 py-2"
          >
            {t('retry')}
          </button>
        </div>
      )}

      {isLoading ? (
        <p role="status" className="mt-8 text-gray-600">
          {t('loading')}
        </p>
      ) : loadError ? null : products.length === 0 ? (
        <div className="mt-8 rounded-xl border border-gray-200 bg-white p-8 text-center">
          <p className="text-sm text-gray-600">
            {t(status === 'all' ? 'empty' : 'emptyFiltered')}
          </p>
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
                            disabled={processingId !== null}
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
                            disabled={processingId !== null}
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

      {result && result.totalPages > 1 && (
        <nav
          aria-label={t('pagination')}
          className="mt-6 flex flex-wrap items-center gap-3"
        >
          <button
            type="button"
            disabled={result.page <= 1 || processingId !== null}
            onClick={() => navigate({ page: result.page - 1 })}
            className="rounded-lg border border-gray-300 px-3 py-2 disabled:opacity-50"
          >
            {t('previousPage')}
          </button>

          <span className="text-sm text-gray-700">
            {t('pageIndicator', {
              page: result.page,
              total: result.totalPages,
            })}
          </span>

          <button
            type="button"
            disabled={result.page >= result.totalPages || processingId !== null}
            onClick={() => navigate({ page: result.page + 1 })}
            className="rounded-lg border border-gray-300 px-3 py-2 disabled:opacity-50"
          >
            {t('nextPage')}
          </button>
        </nav>
      )}
    </div>
  );
}
