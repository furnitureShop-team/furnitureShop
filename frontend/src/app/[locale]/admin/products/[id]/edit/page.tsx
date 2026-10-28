"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { getAdminProduct, type AdminProduct } from "@/lib/adminProductsApi";
import AdminProductForm from "@/widgets/AdminProductForm/AdminProductForm";
import AdminProductImages from "@/widgets/AdminProductImages/AdminProductImages";

export default function EditProductPage() {
  const t = useTranslations("AdminProducts");
  const params = useParams<{ id: string }>();
  const [product, setProduct] = useState<AdminProduct | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    getAdminProduct(params.id)
      .then((data) => {
        if (!cancelled) {
          setProduct(data);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError(t("productLoadError"));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [params.id, t]);

  if (error) {
    return (
      <div className="rounded-xl bg-red-50 p-4 text-red-700">
        {error}
      </div>
    );
  }

  if (!product) {
    return (
      <p className="text-gray-600">
        {t("loadingProduct")}
      </p>
    );
  }

  return (
    <div>
      <h1 className="mb-8 text-3xl font-bold text-gray-900">
        {t("editProduct")}
      </h1>

      <>
        <AdminProductForm product={product} />
        <AdminProductImages
          productId={product.id}
          initialImages={product.images ?? []}
        />
      </>
    </div>
  );
}