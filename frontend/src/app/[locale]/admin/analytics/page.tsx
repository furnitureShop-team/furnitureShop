"use client";

import { useEffect, useState } from "react";
import { usePriceFormatter } from "@/lib/format";
import { useTranslations } from "next-intl";
import {
  type AnalyticsSummary,
  getAnalyticsSummary
} from "@/lib/adminAnalyticsApi";

export default function AdminAnalyticsPage() {
  const t = useTranslations("AdminAnalytics");
  const [summary, setSummary] = useState<AnalyticsSummary | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const formatPrice = usePriceFormatter();
  useEffect(() => {
    let isCancelled = false;

    getAnalyticsSummary()
      .then((data) => {
        if (!isCancelled) {
          setSummary(data);
        }
      })
      .catch((error) => {
        console.error(
          "Failed to load analytics:",
          error,
        );

        if (!isCancelled) {
          setError(
            t("loadError"),
          );
        }
      })
      .finally(() => {
        if (!isCancelled) {
          setIsLoading(false);
        }
      });

    return () => {
      isCancelled = true;
    };
  }, [t]);

  if (isLoading) {
    return (
      <div className="rounded-2xl border border-gray-200 bg-white p-6">
        <p className="text-gray-600">
          {t("loading")}
        </p>
      </div>
    );
  }

  if (error || !summary) {
    return (
      <div className="rounded-2xl border border-red-200 bg-red-50 p-6">
        <p className="text-red-700">
          {error || t("unavailable")}
        </p>
      </div>
    );
  }

  const cards = [
    {
      label: t("totalRevenue"),
      value: formatPrice(Number(summary.totalRevenue), "KGS"),
    },
    {
      label: t("totalOrders"),
      value: summary.totalOrders,
    },
    {
      label: t("newOrders"),
      value: summary.newOrders,
    },
    {
      label: t("processingOrders"),
      value: summary.processingOrders,
    },
    {
      label: t("deliveredOrders"),
      value: summary.deliveredOrders,
    },
    {
      label: t("canceledOrders"),
      value: summary.canceledOrders,
    },
    {
      label: t("users"),
      value: summary.totalUsers,
    },
    {
      label: t("products"),
      value: summary.totalProducts,
    },
  ];

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-bold text-gray-900">
          {t("title")}
        </h1>

        <p className="mt-2 text-gray-600">
          {t("description")}
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((card) => (
          <div
            key={card.label}
            className="rounded-2xl border border-gray-200 bg-white p-6"
          >
            <p className="text-sm text-gray-500">
              {card.label}
            </p>

            <p className="mt-3 text-3xl font-bold text-gray-900">
              {card.value}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}
