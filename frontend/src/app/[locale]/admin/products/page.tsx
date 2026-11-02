"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { deleteAdminProduct, getAdminProducts, type AdminProduct } from "@/lib/adminProductsApi";
import { Link } from "@/i18n/navigation";
import { getCatalogMutationErrorMessage } from "@/lib/catalogMutationError";

const formatPrice = (
  value: string,
  currency: string,
) => {
  return new Intl.NumberFormat("ru-RU", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(Number(value));
};

export default function AdminProductsPage() {
  const t = useTranslations("AdminProducts");
  const accessT = useTranslations("CatalogAccess");

  const [products, setProducts] = useState<AdminProduct[]>([]);
  const [isLoading, setIsLoading] =  useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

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
          setError(t("loadError"));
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
      setError(t("loadError"));
    } finally {
      setIsLoading(false);
    }
  };

  const handleDelete = async (
    product: AdminProduct,
  ) => {
    const confirmed = window.confirm(
      t("deleteConfirm", {
        name: product.name,
      }),
    );

    if (!confirmed) {
      return;
    }

    setDeletingId(product.id);
    setError(null);

    try {
      await deleteAdminProduct(product.id);

      setProducts((current) =>
        current.filter(
          (item) => item.id !== product.id,
        ),
      );
    } catch (requestError) {
      setError(
        getCatalogMutationErrorMessage(
          requestError,
          accessT,
          t("deleteError"),
        ),
      );
    } finally {
      setDeletingId(null);
    }
  };

  if (isLoading) {
    return (
      <div>
        <h1 className="text-3xl font-bold text-gray-900">
          {t("title")}
        </h1>

        <p className="mt-6 text-gray-600">
          {t("loading")}
        </p>
      </div>
    );
  }

  return (
    <div>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">
            {t("title")}
          </h1>

          <p className="mt-2 text-gray-600">
            {t("description")}
          </p>
        </div>
        <div className="flex gap-3">
          <Link
            href="/admin/products/new"
            className="rounded-xl bg-gray-300 px-4 py-2 text-sm font-medium text-dark"
          >
            {t("create")}
          </Link>

          <button
            type="button"
            onClick={() => void loadProducts()}
            className="rounded-xl border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700"
          >
            {t("refresh")}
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
          <p className="text-gray-600">
            {t("empty")}
          </p>
        </div>
      ) : (
        <div className="mt-8 overflow-hidden rounded-2xl border border-gray-200 bg-white">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="bg-gray-50">
              <tr>
                <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-wider text-gray-500">
                  {t("product")}
                </th>

                <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-wider text-gray-500">
                  {t("category")}
                </th>

                <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-wider text-gray-500">
                  {t("price")}
                </th>

                <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-wider text-gray-500">
                  {t("stock")}
                </th>

                <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-wider text-gray-500">
                  {t("labels")}
                </th>

                <th className="px-5 py-4 text-right text-xs font-semibold uppercase tracking-wider text-gray-500">
                  {t("actions")}
                </th>
              </tr>
              </thead>

              <tbody className="divide-y divide-gray-200">
              {products.map((product) => (
                <tr
                  key={product.id}
                  className="hover:bg-gray-50"
                >
                  <td className="px-5 py-4">
                    <p className="font-medium text-gray-900">
                      {product.name}
                    </p>

                    <p className="mt-1 text-xs text-gray-500">
                      {product.slug}
                    </p>
                  </td>

                  <td className="whitespace-nowrap px-5 py-4 text-sm text-gray-600">
                    {product.category?.name ??
                      product.categoryId}
                  </td>

                  <td className="whitespace-nowrap px-5 py-4">
                    <p className="font-semibold text-gray-900">
                      {formatPrice(
                        product.price,
                        product.currency,
                      )}
                    </p>

                    {product.oldPrice && (
                      <p className="mt-1 text-xs text-gray-400 line-through">
                        {formatPrice(
                          product.oldPrice,
                          product.currency,
                        )}
                      </p>
                    )}
                  </td>

                  <td className="whitespace-nowrap px-5 py-4">
                      <span
                        className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${
                          product.stock > 0
                            ? "bg-green-50 text-green-700"
                            : "bg-red-50 text-red-700"
                        }`}
                      >
                        {product.stock}
                      </span>
                  </td>

                  <td className="px-5 py-4">
                    <div className="flex flex-wrap gap-1">
                      {product.isNew && (
                        <span className="rounded-full bg-blue-50 px-2 py-1 text-xs font-medium text-blue-700">
                            NEW
                        </span>
                      )}

                      {product.isHit && (
                        <span className="rounded-full bg-amber-50 px-2 py-1 text-xs font-medium text-amber-700">
                            HIT
                        </span>
                      )}

                      {product.isSale && (
                        <span className="rounded-full bg-red-50 px-2 py-1 text-xs font-medium text-red-700">
                            SALE
                        </span>
                      )}

                      {!product.isNew &&
                        !product.isHit &&
                        !product.isSale && (
                          <span className="text-xs text-gray-400">
                              —
                          </span>
                        )}
                    </div>
                  </td>

                  <td className="whitespace-nowrap px-5 py-4 text-right">
                    <Link
                      href={`/admin/products/${product.id}/edit`}
                      className="rounded-lg px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-100"
                    >
                      {t("edit")}
                    </Link>
                    <button
                      type="button"
                      disabled={
                        deletingId === product.id
                      }
                      onClick={() =>
                        void handleDelete(product)
                      }
                      className="rounded-lg px-3 py-2 text-sm font-medium text-red-600 transition hover:bg-red-50 disabled:cursor-wait disabled:opacity-50"
                    >
                      {deletingId === product.id
                        ? t("deleting")
                        : t("delete")}
                    </button>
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