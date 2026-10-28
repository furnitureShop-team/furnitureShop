"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Link, useRouter } from "@/i18n/navigation";
import { CartItem, useCartHydrated, useCartStore } from "@/store/useCartStore";
import { CartItemRow } from "@/components/CartItemRow";
import { createOrder } from "@/services/orders.service";

export default function CartPage() {
  const t = useTranslations("Cart");
  const router = useRouter();

  const {
    items: entries,
    products,
    status,
    refreshCart,
    clearCart,
    getTotalPrice,
    getTotalCount,
  } = useCartStore();

  const hydrated = useCartHydrated();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [checkoutError, setCheckoutError] = useState("");
  const [showCheckoutForm, setShowCheckoutForm] = useState(false);
  const [formData, setFormData] = useState({
    name: "",
    phone: "",
    address: "",
  });

  useEffect(() => {
    if (hydrated) {
      void refreshCart();
    }
  }, [hydrated, refreshCart]);

  if (!hydrated) {
    return (
      <div
        className="min-h-[70vh] flex items-center justify-center px-4"
        role="status"
      >
        <div className="animate-pulse text-gray-400 font-medium">
          {t("loading")}
        </div>
      </div>
    );
  }

  if (entries.length > 0 && (status === "idle" || status === "loading")) {
    return (
      <div
        className="min-h-[70vh] flex items-center justify-center px-4"
        role="status"
      >
        {t("loading")}
      </div>
    );
  }

  if (entries.length > 0 && status === "error") {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center gap-4 px-4 text-center">
        <p role="alert">{t("loadError")}</p>

        <button
          onClick={() => void refreshCart()}
          className="bg-brand hover:bg-brand-hover px-6 py-3 rounded-xl"
        >
          {t("retry")}
        </button>
      </div>
    );
  }

  const items: CartItem[] = entries.flatMap((entry) => {
    const product = products[entry.productId];

    return product ? [{ ...product, quantity: entry.quantity }] : [];
  });

  const totalPrice = getTotalPrice();
  const totalCount = getTotalCount();

  if (items.length === 0) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center text-center px-4">
        <div className="w-24 h-24 bg-gray-100 rounded-full flex items-center justify-center mb-6 text-3xl">
          🛒
        </div>
        <h1 className="text-3xl font-bold text-charcoal mb-2">
          {t("emptyTitle")}
        </h1>
        <p className="text-gray-500 mb-8 max-w-md">{t("emptyText")}</p>
        <Link
          href="/catalog"
          className="bg-brand hover:bg-brand-hover text-charcoal font-medium px-8 py-3.5 rounded-full transition shadow-lg"
        >
          {t("emptyCta")}
        </Link>
      </div>
    );
  }

  const handleCheckoutSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim() || !formData.phone.trim()) {
      setCheckoutError(t("validationError"));
      return;
    }

    setIsSubmitting(true);
    setCheckoutError("");

    try {
      const orderPayload = {
        customerName: formData.name.trim(),
        customerPhone: formData.phone.trim(),
        deliveryAddress: formData.address.trim() || "Самовывоз",
        items: items.map((item) => ({
          productId: item.id,
          quantity: item.quantity,
        })),
      };

      const createdOrder = await createOrder(orderPayload);
      clearCart();
      router.push(`/order-confirmation?orderId=${createdOrder.id}`);
    } catch (err: unknown) {
      console.error("Order creation failed:", err);
      setCheckoutError(t("submitError"));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="bg-bone min-h-screen py-12">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between items-center mb-8">
          <h1 className="text-3xl font-bold text-charcoal">
            {t("title")}{" "}
            <span className="text-gray-400 text-xl font-normal">
              ({totalCount})
            </span>
          </h1>
          <button
            onClick={clearCart}
            className="text-xs text-red-500 hover:underline font-medium"
          >
            {t("clear")}
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          <div className="lg:col-span-2 bg-white rounded-3xl p-6 shadow-sm border border-gray-100">
            {items.map((item) => (
              <CartItemRow key={item.id} item={item} />
            ))}
          </div>

          <div className="bg-white rounded-3xl p-6 shadow-sm border border-gray-100 h-fit space-y-6">
            <h2 className="text-xl font-bold text-charcoal border-b border-gray-100 pb-4">
              {t("orderDetails")}
            </h2>

            <div className="space-y-3 text-sm">
              <div className="flex justify-between text-gray-600">
                <span>
                  {t("items")} ({totalCount}):
                </span>
                <span className="font-semibold text-charcoal">
                  {totalPrice.toLocaleString("ru-RU")} сом
                </span>
              </div>
              <div className="flex justify-between text-gray-600">
                <span>{t("delivery")}:</span>
                <span className="text-emerald-600 font-medium">
                  {t("free")}
                </span>
              </div>
            </div>

            <div className="border-t border-gray-100 pt-4 flex justify-between items-end">
              <div>
                <span className="text-xs text-gray-400 block">
                  {t("total")}:
                </span>
                <span className="text-2xl font-bold text-brand-dark">
                  {totalPrice.toLocaleString("ru-RU")} сом
                </span>
              </div>
            </div>

            {checkoutError && (
              <p className="text-xs text-red-600 font-medium">
                {checkoutError}
              </p>
            )}

            {!showCheckoutForm ? (
              <button
                onClick={() => setShowCheckoutForm(true)}
                className="w-full bg-brand hover:bg-brand-hover text-charcoal font-bold py-4 rounded-2xl transition shadow-lg active:scale-[0.98]"
              >
                {t("checkout")}
              </button>
            ) : (
              <form onSubmit={handleCheckoutSubmit} className="space-y-4 pt-2">
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">
                    {t("nameLabel")}
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.name}
                    onChange={(e) =>
                      setFormData({ ...formData, name: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm border border-gray-200 rounded-xl focus:outline-none focus:border-brand"
                    placeholder={t("namePlaceholder")}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">
                    {t("phoneLabel")}
                  </label>
                  <input
                    type="tel"
                    required
                    value={formData.phone}
                    onChange={(e) =>
                      setFormData({ ...formData, phone: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm border border-gray-200 rounded-xl focus:outline-none focus:border-brand"
                    placeholder={t("phonePlaceholder")}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">
                    {t("addressLabel")}
                  </label>
                  <input
                    type="text"
                    value={formData.address}
                    onChange={(e) =>
                      setFormData({ ...formData, address: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm border border-gray-200 rounded-xl focus:outline-none focus:border-brand"
                    placeholder={t("addressPlaceholder")}
                  />
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full bg-brand hover:bg-brand-hover text-charcoal font-bold py-3.5 rounded-2xl transition shadow-md disabled:opacity-50"
                >
                  {isSubmitting ? t("submitting") : t("submitOrder")}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
