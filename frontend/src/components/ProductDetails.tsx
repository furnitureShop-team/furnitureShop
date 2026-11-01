"use client";

import Image from "next/image";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { useCartStore } from "@/store/useCartStore";
import { usePriceFormatter } from "@/lib/format";
import type { Product } from "@/types/product";

interface ProductDetailsProps {
  product: Product;
}

export const ProductDetails = ({ product }: ProductDetailsProps) => {
  const t = useTranslations("ProductDetails");
  const tp = useTranslations("Product");
  const formatPrice = usePriceFormatter();

  const addToCart = useCartStore((state) => state.addToCart);
  const cartQuantity = useCartStore(
    (state) =>
      state.items.find((item) => item.productId === product.id)?.quantity ?? 0,
  );

  const [selectedImageId, setSelectedImageId] = useState<string | null>(null);
  const [failedImages, setFailedImages] = useState<string[]>([]);
  const [quantity, setQuantity] = useState(1);

  const [message, setMessage] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [isAdding, setIsAdding] = useState(false);

  const images = product.images
    .filter(
      (image) =>
        image.type === "IMAGE" &&
        image.url &&
        !failedImages.includes(image.id),
    )
    .sort(
      (a, b) =>
        Number(b.isMain) - Number(a.isMain) || a.sortOrder - b.sortOrder,
    );

  const selectedImage =
    images.find((image) => image.id === selectedImageId) ?? images[0];

  const price = Number(product.price);
  const oldPrice = product.oldPrice ? Number(product.oldPrice) : 0;
  const hasDiscount = oldPrice > price;
  const discountPercent = hasDiscount
    ? Math.round((1 - price / oldPrice) * 100)
    : 0;

  const inStock = product.stock > 0;
  const remaining = Math.max(0, product.stock - cartQuantity);
  const selectedQuantity = Math.min(quantity, remaining);

  const labels: Record<string, string> = {
    material: t("material"),
    assemblyRequired: t("assemblyRequired"),
  };

  const formatValue = (value: unknown): string => {
    if (value === null || value === undefined) return "";

    if (typeof value === "boolean") {
      return value ? t("yes") : t("no");
    }

    if (Array.isArray(value)) {
      return value.map(formatValue).filter(Boolean).join(", ");
    }

    if (typeof value === "object") {
      return Object.entries(value)
        .map(([key, item]) => {
          const text = formatValue(item);
          return text ? `${labels[key] ?? key}: ${text}` : "";
        })
        .filter(Boolean)
        .join("; ");
    }

    return String(value).trim();
  };

  const characteristics = Object.entries(product.characteristics ?? {})
    .map(([key, value]) => ({
      key,
      label: labels[key] ?? key,
      value: formatValue(value),
    }))
    .filter((item) => item.value !== "");

  const handleImageError = (id: string) => {
    setFailedImages((previous) =>
      previous.includes(id) ? previous : [...previous, id],
    );
  };

  const handleAddToCart = async () => {
    const currentQuantity =
      useCartStore.getState().items.find(
        (item) => item.productId === product.id,
      )?.quantity ?? 0;

    const amount = Math.min(
      quantity,
      Math.max(0, product.stock - currentQuantity),
    );

    if (amount === 0) return;

    setIsAdding(true);
    setMessage("");
    setErrorMsg("");

    try {
      await addToCart(product, amount);
      setMessage(t("addedToCart", { count: amount }));
    } catch (err) {
      console.error("Failed to add to cart:", err);
      setErrorMsg("Не удалось добавить товар в корзину");
    } finally {
      setIsAdding(false);
    }
  };

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 md:py-8">
      <nav
        aria-label={t("breadcrumbs")}
        className="flex flex-wrap items-center gap-2 text-sm text-gray-500 mb-8"
      >
        <Link href="/" className="hover:text-brand-dark">
          {t("home")}
        </Link>
        <span aria-hidden="true">/</span>
        <Link href="/catalog" className="hover:text-brand-dark">
          {t("catalog")}
        </Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page" className="text-charcoal break-words">
          {product.name}
        </span>
      </nav>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 lg:gap-12 items-start">
        <div className="min-w-0">
          <div className="relative aspect-[4/3] bg-white rounded-3xl border border-gray-100 overflow-hidden">
            {selectedImage ? (
              <Image
                key={selectedImage.id}
                src={selectedImage.url}
                alt={selectedImage.alt || product.name}
                fill
                unoptimized
                sizes="(max-width: 1024px) 100vw, 50vw"
                className="object-contain p-4 sm:p-8"
                onError={() => handleImageError(selectedImage.id)}
              />
            ) : (
              <div className="flex items-center justify-center h-full text-gray-500">
                {t("noImage")}
              </div>
            )}
          </div>

          {images.length > 1 && (
            <div className="flex flex-wrap gap-3 mt-4">
              {images.map((image, index) => (
                <button
                  key={image.id}
                  type="button"
                  aria-label={t("showImage", { number: index + 1 })}
                  aria-pressed={selectedImage?.id === image.id}
                  onClick={() => setSelectedImageId(image.id)}
                  className={`relative w-20 h-20 rounded-xl overflow-hidden bg-white border-2 transition ${
                    selectedImage?.id === image.id
                      ? "border-brand"
                      : "border-gray-100 hover:border-gray-300"
                  }`}
                >
                  <Image
                    src={image.url}
                    alt=""
                    fill
                    unoptimized
                    sizes="80px"
                    className="object-contain p-2"
                    onError={() => handleImageError(image.id)}
                  />
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="min-w-0">
          <div className="flex flex-wrap gap-2 mb-4">
            {product.isHit && (
              <span className="bg-brand text-charcoal text-xs font-semibold px-3 py-1 rounded-lg">
                {t("hit")}
              </span>
            )}
            {product.isNew && (
              <span className="bg-charcoal text-white text-xs font-semibold px-3 py-1 rounded-lg">
                {t("new")}
              </span>
            )}
            {hasDiscount && (
              <span className="bg-red-50 text-red-600 text-xs font-semibold px-3 py-1 rounded-lg">
                -{discountPercent}%
              </span>
            )}
          </div>

          <h1 className="text-3xl md:text-4xl font-bold text-charcoal break-words">
            {product.name}
          </h1>

          {product.category?.name && (
            <p className="text-gray-500 mt-3">{product.category.name}</p>
          )}

          <div className="mt-8">
            {hasDiscount && (
              <p className="text-gray-400 line-through mb-1">
                {formatPrice(oldPrice)}
              </p>
            )}

            <p className="text-3xl md:text-4xl font-bold text-charcoal">
              {formatPrice(price)}
            </p>

            {hasDiscount && (
              <p className="text-sm text-red-600 mt-2">
                {t("saving", {
                  amount: formatPrice(oldPrice - price),
                })}
              </p>
            )}
          </div>

          <p
            className={`mt-6 font-medium ${
              inStock ? "text-green-700" : "text-gray-500"
            }`}
          >
            {inStock
              ? t("inStock", { count: product.stock })
              : tp("outOfStock")}
          </p>

          <div className="flex flex-col sm:flex-row gap-4 mt-6">
            {inStock && remaining > 0 && (
              <div className="flex items-center justify-between border border-gray-200 rounded-xl bg-white">
                <button
                  type="button"
                  aria-label={t("decrease", { name: product.name })}
                  disabled={selectedQuantity <= 1 || isAdding}
                  onClick={() => {
                    setQuantity(selectedQuantity - 1);
                    setMessage("");
                    setErrorMsg("");
                  }}
                  className="w-12 h-12 text-xl disabled:opacity-30 enabled:cursor-pointer disabled:cursor-default"
                >
                  −
                </button>

                <output
                  aria-label={t("quantity")}
                  className="min-w-10 text-center font-medium"
                >
                  {selectedQuantity}
                </output>

                <button
                  type="button"
                  aria-label={t("increase", { name: product.name })}
                  disabled={selectedQuantity >= remaining || isAdding}
                  onClick={() => {
                    setQuantity(selectedQuantity + 1);
                    setMessage("");
                    setErrorMsg("");
                  }}
                  className="cursor-pointer w-12 h-12 text-xl disabled:opacity-30"
                >
                  +
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={handleAddToCart}
              disabled={remaining === 0 || isAdding}
              className="cursor-pointer flex-1 bg-brand hover:bg-brand-hover text-charcoal px-8 py-3 rounded-xl
              font-semibold transition disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {isAdding ? (
                "..."
              ) : !inStock ? (
                tp("outOfStock")
              ) : remaining === 0 ? (
                t("cartLimit")
              ) : (
                tp("addToCart")
              )}
            </button>
          </div>

          <p role="status" className="min-h-6 mt-3 text-sm text-green-700">
            {message}
          </p>

          {errorMsg && (
            <p role="alert" className="min-h-6 mt-1 text-sm text-red-600">
              {errorMsg}
            </p>
          )}
        </div>
      </div>

      {(product.description?.trim() || characteristics.length > 0) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 lg:gap-12 mt-12 pt-10 border-t border-gray-200">
          {product.description?.trim() && (
            <div>
              <h2 className="text-2xl font-bold mb-5">{t("description")}</h2>
              <p className="text-gray-600 leading-relaxed whitespace-pre-line break-words">
                {product.description}
              </p>
            </div>
          )}

          {characteristics.length > 0 && (
            <div>
              <h2 className="text-2xl font-bold mb-5">
                {t("characteristics")}
              </h2>
              <dl>
                {characteristics.map((item) => (
                  <div
                    key={item.key}
                    className="grid grid-cols-2 gap-4 py-3 border-b border-gray-200"
                  >
                    <dt className="text-gray-500 break-words">{item.label}</dt>
                    <dd className="text-charcoal font-medium text-right break-words">
                      {item.value}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
        </div>
      )}
    </section>
  );
};