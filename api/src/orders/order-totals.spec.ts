import { describe, expect, it } from 'vitest';
import { Prisma } from '@prisma/client';
import { calculateOrderTotals } from './order-totals.js';

describe('calculateOrderTotals', () => {
  it('adds the delivery fee to the items subtotal', () => {
    const result = calculateOrderTotals(
      [
        { unitPrice: new Prisma.Decimal('0.10'), quantity: 1 },
        { unitPrice: new Prisma.Decimal('0.20'), quantity: 1 },
      ],
      new Prisma.Decimal('5.00'),
    );

    expect(result.itemsSubtotal.toFixed(2)).toBe('0.30');
    expect(result.totalAmount.toFixed(2)).toBe('5.30');
  });

  it('keeps the total equal to the items subtotal when delivery is free', () => {
    const result = calculateOrderTotals(
      [{ unitPrice: new Prisma.Decimal('12.50'), quantity: 2 }],
      new Prisma.Decimal('0.00'),
    );

    expect(result.totalAmount.toFixed(2)).toBe('25.00');
  });
});
