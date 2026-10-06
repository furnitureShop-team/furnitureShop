"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useCartStore } from "@/store/useCartStore";
import { CartItemRow } from "@/components/CartItemRow";

export default function CartPage() {
  const { items, clearCart, getTotalPrice, getTotalCount } = useCartStore();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) return null;

  const totalPrice = getTotalPrice();
  const totalCount = getTotalCount();

  if (items.length === 0) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center text-center px-4">
        <div className="w-24 h-24 bg-gray-100 rounded-full flex items-center justify-center mb-6 text-3xl">
          🛒
        </div>
        <h1 className="text-3xl font-bold text-charcoal mb-2">
          Ваша корзина пуста
        </h1>
        <p className="text-gray-500 mb-8 max-w-md">
          Похоже, вы еще ничего не добавили. Перейдите в каталог, чтобы выбрать
          мебель для вашего дома.
        </p>
        <Link
          href="/#catalog"
          className="bg-gold-500 hover:bg-gold-600 text-white font-medium px-8 py-3.5 rounded-full transition shadow-lg shadow-gold-500/30"
        >
          Перейти к покупкам
        </Link>
      </div>
    );
  }

  return (
    <div className="bg-bone min-h-screen py-12">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between items-center mb-8">
          <h1 className="text-3xl font-bold text-charcoal">
            Корзина{" "}
            <span className="text-gray-400 text-xl font-normal">
              ({totalCount})
            </span>
          </h1>
          <button
            onClick={clearCart}
            className="text-xs text-red-500 hover:underline font-medium"
          >
            Очистить корзину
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
              Детали заказа
            </h2>

            <div className="space-y-3 text-sm">
              <div className="flex justify-between text-gray-600">
                <span>Товары ({totalCount}):</span>
                <span className="font-semibold text-charcoal">
                  {totalPrice.toLocaleString("ru-RU")} сом
                </span>
              </div>
              <div className="flex justify-between text-gray-600">
                <span>Доставка:</span>
                <span className="text-emerald-600 font-medium">Бесплатно</span>
              </div>
            </div>

            <div className="border-t border-gray-100 pt-4 flex justify-between items-end">
              <div>
                <span className="text-xs text-gray-400 block">К оплате:</span>
                <span className="text-2xl font-bold text-gold-600">
                  {totalPrice.toLocaleString("ru-RU")} сом
                </span>
              </div>
            </div>

            <button className="w-full bg-gold-500 hover:bg-gold-600 text-white font-bold py-4 rounded-2xl transition shadow-lg shadow-gold-500/30 active:scale-[0.98]">
              Оформить заказ
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
