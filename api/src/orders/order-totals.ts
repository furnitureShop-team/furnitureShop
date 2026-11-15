import { Prisma } from '@prisma/client';

type OrderTotalItem = {
  unitPrice: Prisma.Decimal;
  quantity: number;
};

export function calculateOrderTotal(
  items: readonly OrderTotalItem[],
  deliveryFee: Prisma.Decimal,
): Prisma.Decimal {
  const itemsSubtotal = items.reduce(
    (sum, item) => sum.plus(item.unitPrice.mul(item.quantity)),
    new Prisma.Decimal(0),
  );

  return itemsSubtotal.plus(deliveryFee);
}
