"use client";

import { useEffect, useState } from "react";
import { getAnalyticsSummary, type AnalyticsSummary } from "@/lib/adminAnalyticsApi";

export default function AdminAnalyticsPage() {
  const [summary, setSummary] = useState<AnalyticsSummary | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");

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
            "Failed to load analytics.",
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
  }, []);

  if (isLoading) {
    return (
      <div className="rounded-2xl border border-gray-200 bg-white p-6">
        <p className="text-gray-600">
          Loading analytics...
        </p>
      </div>
    );
  }

  if (error || !summary) {
    return (
      <div className="rounded-2xl border border-red-200 bg-red-50 p-6">
        <p className="text-red-700">
          {error || "Analytics data is unavailable."}
        </p>
      </div>
    );
  }

  const cards = [
    {
      label: "Total Revenue",
      value: `${summary.totalRevenue} KGS`,
    },
    {
      label: "Total Orders",
      value: summary.totalOrders,
    },
    {
      label: "New Orders",
      value: summary.newOrders,
    },
    {
      label: "Processing Orders",
      value: summary.processingOrders,
    },
    {
      label: "Delivered Orders",
      value: summary.deliveredOrders,
    },
    {
      label: "Canceled Orders",
      value: summary.canceledOrders,
    },
    {
      label: "Users",
      value: summary.totalUsers,
    },
    {
      label: "Products",
      value: summary.totalProducts,
    },
  ];

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-bold text-gray-900">
          Analytics
        </h1>

        <p className="mt-2 text-gray-600">
          Overview of sales and store activity.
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