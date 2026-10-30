import { notFound } from "next/navigation";
import { ProductDetails } from "@/components/ProductDetails";
import { getProductById } from "@/lib/api";

export default async function ProductPage({
                                            params,
                                          }: {
  params: Promise<{ locale: string; id: string }>;
}) {
  const { id } = await params;
  const product = await getProductById(id);

  if (!product) {
    notFound();
  }

  return <ProductDetails key={product.id} product={product} />;
}