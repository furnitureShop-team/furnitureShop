"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { getAdminOrders, updateAdminOrderStatus } from "@/lib/adminOrdersApi";
import type { AdminOrder, OrderStatus } from "@/types/order";

const statuses: OrderStatus[] = [
  "NEW",
  "PROCESSING",
  "DELIVERED",
  "CANCELED",
];

const formatPrice = (
  value: string | number,
  currency: string,
) => {
  const amount = Number(value);

  return new Intl.NumberFormat("ru-RU", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(amount);
};

export default function AdminOrdersPage() {
  const t = useTranslations("AdminOrders");

  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [updatingId, setUpdatingId] =
    useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    getAdminOrders()
      .then((data) => {
        if (!cancelled) {
          setOrders(data);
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

  const loadOrders = async () => {
    setIsLoading(true);
    setError(null);

    try {
      const data = await getAdminOrders();
      setOrders(data);
    } catch {
      setError(t("loadError"));
    } finally {
      setIsLoading(false);
    }
  };

  const handleStatusChange = async (
    orderId: string,
    status: OrderStatus,
  ) => {
    const previousOrders = orders;

    setUpdatingId(orderId);
    setError(null);

    setOrders((currentOrders) =>
      currentOrders.map((order) =>
        order.id === orderId
          ? {
            ...order,
            status,
          }
          : order,
      ),
    );

    try {
      const updatedOrder =
        await updateAdminOrderStatus(
          orderId,
          status,
        );

      setOrders((currentOrders) =>
        currentOrders.map((order) =>
          order.id === orderId
            ? {
              ...order,
              ...updatedOrder,
            }
            : order,
        ),
      );
    } catch {
      setOrders(previousOrders);
      setError(t("updateError"));
    } finally {
      setUpdatingId(null);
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

        <button
          type="button"
          onClick={() => void loadOrders()}
          className="self-start rounded-xl border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 transition hover:bg-gray-100"
        >
          {t("refresh")}
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="mt-6 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {error}
        </div>
      )}

      {orders.length === 0 ? (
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
                  {t("order")}
                </th>

                <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-wider text-gray-500">
                  {t("customer")}
                </th>

                <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-wider text-gray-500">
                  {t("date")}
                </th>

                <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-wider text-gray-500">
                  {t("total")}
                </th>

                <th className="px-5 py-4 text-left text-xs font-semibold uppercase tracking-wider text-gray-500">
                  {t("status")}
                </th>
              </tr>
              </thead>

              <tbody className="divide-y divide-gray-200">
              {orders.map((order) => (
                <tr
                  key={order.id}
                  className="transition hover:bg-gray-50"
                >
                  <td className="whitespace-nowrap px-5 py-4">
                    <p className="font-medium text-gray-900">
                      #{order.id.slice(0, 8)}
                    </p>

                    <p className="mt-1 text-xs text-gray-500">
                      {order.deliveryMethod}
                    </p>
                  </td>

                  <td className="px-5 py-4">
                    <p className="font-medium text-gray-900">
                      {order.customerName}
                    </p>

                    <p className="mt-1 text-sm text-gray-500">
                      {order.customerPhone}
                    </p>

                    {order.customerEmail && (
                      <p className="mt-1 text-xs text-gray-400">
                        {order.customerEmail}
                      </p>
                    )}
                  </td>

                  <td className="whitespace-nowrap px-5 py-4 text-sm text-gray-600">
                    {new Intl.DateTimeFormat(
                      "ru-RU",
                      {
                        dateStyle: "medium",
                        timeStyle: "short",
                      },
                    ).format(
                      new Date(order.createdAt),
                    )}
                  </td>

                  <td className="whitespace-nowrap px-5 py-4 font-semibold text-gray-900">
                    {formatPrice(
                      order.totalAmount,
                      order.currency,
                    )}
                  </td>

                  <td className="whitespace-nowrap px-5 py-4">
                    <select
                      value={order.status}
                      disabled={
                        updatingId === order.id
                      }
                      onChange={(event) =>
                        void handleStatusChange(
                          order.id,
                          event.target
                            .value as OrderStatus,
                        )
                      }
                      className="rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 outline-none transition focus:border-gray-900 disabled:cursor-wait disabled:opacity-60"
                    >
                      {statuses.map((status) => (
                        <option
                          key={status}
                          value={status}
                        >
                          {t(
                            `statuses.${status}`,
                          )}
                        </option>
                      ))}
                    </select>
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