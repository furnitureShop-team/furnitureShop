import type { Prisma } from '@prisma/client';
import { fixture, id } from './helpers.ts';

export async function seedOrders(
  db: Prisma.TransactionClient,
  productSlugs: ReadonlyMap<string, string>,
): Promise<void> {
  const orders = [
    [
      'order-new',
      'user',
      'NEW',
      'COURIER',
      'CASH_ON_DELIVERY',
      'sofa',
      'Уютный диван',
      '32000.00',
      1,
      '500.00',
      '32500.00',
    ],
    [
      'order-processing',
      null,
      'PROCESSING',
      'PICKUP',
      'MBANK',
      'table',
      'Обеденный стол из дуба',
      '12500.00',
      1,
      '0.00',
      '12500.00',
    ],
    [
      'order-delivered',
      'company',
      'DELIVERED',
      'PICKUP',
      'BANK_TRANSFER',
      'chair',
      'Офисное кресло «Рабочий день»',
      '8900.00',
      2,
      '0.00',
      '17800.00',
    ],
    [
      'order-canceled',
      'user',
      'CANCELED',
      'COURIER',
      'ELKART',
      'bed',
      'Кровать «Тихое утро»',
      '28000.00',
      1,
      '500.00',
      '28500.00',
    ],
  ] as const;

  for (const [
    name,
    user,
    status,
    deliveryMethod,
    paymentMethod,
    product,
    productName,
    unitPrice,
    quantity,
    deliveryFee,
    totalAmount,
  ] of orders) {
    const productSlug = productSlugs.get(id(product));

    if (!productSlug) {
      throw new Error(`Не найден slug демотовара: ${product}`);
    }

    await db.order.upsert(
      fixture(name, {
        userId: user ? id(user) : null,
        status,
        deliveryMethod,
        paymentMethod,
        customerName: user === 'company' ? 'Demo Company' : 'Demo Customer',
        customerPhone:
          user === 'company' ? '+996000000002' : '+996000000001',
        customerEmail:
          user === 'company'
            ? 'company@example.test'
            : 'buyer@example.test',
        userType: user === 'company' ? 'COMPANY' : 'INDIVIDUAL',
        companyName: user === 'company' ? 'Demo Furniture Company' : null,
        inn: user === 'company' ? '00000000000000' : null,
        okpo: user === 'company' ? '00000000' : null,
        deliveryAddress:
          deliveryMethod === 'COURIER'
            ? '1 Sample Street (do not deliver)'
            : null,
        totalAmount,
        deliveryFee,
        currency: 'KGS',
        comment: 'Test order. Do not process.',
      }),
    );

    await db.orderItem.upsert(
      fixture(`${name}-item`, {
        orderId: id(name),
        productId: id(product),
        productName,
        productSlug,
        unitPrice,
        quantity,
      }),
    );
  }
}