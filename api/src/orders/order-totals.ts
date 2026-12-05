import { Prisma } from '@prisma/client';

export interface OrderPricedItem {
  unitPrice: Prisma.Decimal;
  quantity: number;
}

export function calculateOrderTotals(
  items: readonly OrderPricedItem[],
  deliveryFee: Prisma.Decimal,
) {
  const itemsSubtotal = items.reduce(
    (sum, item) => sum.plus(item.unitPrice.mul(item.quantity)),
    new Prisma.Decimal(0),
  );

  return {
    itemsSubtotal,
    deliveryFee,
    totalAmount: itemsSubtotal.plus(deliveryFee),
  };
}
