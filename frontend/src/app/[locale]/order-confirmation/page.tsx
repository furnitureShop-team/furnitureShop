"use client";

import { useEffect, useState, use } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import {
  getOrderConfirmation,
  PublicOrderConfirmation,
} from "@/services/orders.service";

interface OrderConfirmationPageProps {
  searchParams: Promise<{ orderId?: string }>;
}

export default function OrderConfirmationPage({
  searchParams,
}: OrderConfirmationPageProps) {
  const t = useTranslations("OrderConfirmation");
  const params = use(searchParams);
  const orderId = params.orderId;

  const [order, setOrder] = useState<PublicOrderConfirmation | null>(null);
  const [loading, setLoading] = useState<boolean>(() => Boolean(orderId));
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!orderId) {
      return;
    }

    let isMounted = true;

    getOrderConfirmation(orderId)
      .then((data) => {
        if (isMounted) {
          setOrder(data);
        }
      })
      .catch((err) => {
        console.error("Failed to load public order confirmation:", err);
        if (isMounted) {
          setError(true);
        }
      })
      .finally(() => {
        if (isMounted) {
          setLoading(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [orderId]);

  if (loading) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center">
        <div className="w-12 h-12 border-4 border-brand border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (error || !order) {
    return (
      <main className="max-w-3xl mx-auto px-4 py-16 text-center">
        <div className="bg-white rounded-3xl p-8 shadow-sm border border-gray-100">
          <div className="text-4xl mb-4">📦</div>
          <h1 className="text-2xl font-bold text-charcoal mb-2">
            {t("fallbackTitle")}
          </h1>
          <p className="text-gray-500 mb-6">{t("fallbackMessage")}</p>
          <Link
            href="/catalog"
            className="inline-block bg-brand hover:bg-brand-hover text-charcoal font-semibold px-8 py-3.5 rounded-full transition"
          >
            {t("returnToCatalog")}
          </Link>
        </div>
      </main>
    );
  }

  const finalTotal = order.totalPrice ?? order.totalSum ?? 0;

  return (
    <main className="max-w-3xl mx-auto px-4 py-16">
      <div className="bg-white rounded-3xl p-8 shadow-sm border border-gray-100">
        <div className="text-center mb-8">
          <div className="w-16 h-16 bg-green-100 text-green-600 rounded-full flex items-center justify-center text-3xl mx-auto mb-4">
            ✓
          </div>
          <h1 className="text-3xl font-bold text-charcoal mb-2">
            {t("title")}
          </h1>
          <p className="text-gray-500 text-sm">
            {t("orderNumber")}{" "}
            <span className="font-mono font-semibold text-charcoal">
              {order.orderNumber || order.id}
            </span>
          </p>
          <p className="text-gray-400 text-xs mt-1">
            {t("status")}{" "}
            <span className="uppercase font-medium text-brand-dark">
              {order.status}
            </span>
          </p>
        </div>

        {order.items && order.items.length > 0 && (
          <div className="border-t border-b border-gray-100 py-6 mb-6">
            <h2 className="text-lg font-bold text-charcoal mb-4">
              {t("itemsTitle")}
            </h2>
            <div className="space-y-3">
              {order.items.map((item) => (
                <div
                  key={item.id}
                  className="flex justify-between items-center text-sm"
                >
                  <span className="text-gray-700">
                    {item.product?.name || "Product"} × {item.quantity}
                  </span>
                  <span className="font-semibold text-charcoal">
                    {Number(item.price) * item.quantity} сом
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="flex justify-between items-center mb-8">
          <span className="text-gray-600 font-medium">{t("total")}</span>
          <span className="text-2xl font-bold text-brand-dark">
            {Number(finalTotal)} сом
          </span>
        </div>

        <div className="text-center">
          <Link
            href="/catalog"
            className="inline-block bg-brand hover:bg-brand-hover text-charcoal font-semibold px-8 py-3.5 rounded-full transition shadow-md"
          >
            {t("continueShopping")}
          </Link>
        </div>
      </div>
    </main>
  );
}
