import { describe, expect, it } from 'vitest';
import { Prisma } from '@prisma/client';
import { calculateOrderTotals } from './order-totals.js';

describe('calculateOrderTotals', () => {
  it('calculates subtotal and adds delivery fee to total', () => {
    const result = calculateOrderTotals(
      [
        { unitPrice: new Prisma.Decimal('0.10'), quantity: 1 },
        { unitPrice: new Prisma.Decimal('0.20'), quantity: 1 },
      ],
      new Prisma.Decimal('5.00'),
    );

    expect(result.itemsSubtotal.toFixed(2)).toBe('0.30');
    expect(result.deliveryFee.toFixed(2)).toBe('5.00');
    expect(result.totalAmount.toFixed(2)).toBe('5.30');
  });

  it('calculates total with free delivery', () => {
    const result = calculateOrderTotals(
      [{ unitPrice: new Prisma.Decimal('199.99'), quantity: 2 }],
      new Prisma.Decimal('0.00'),
    );

    expect(result.itemsSubtotal.toFixed(2)).toBe('399.98');
    expect(result.totalAmount.toFixed(2)).toBe('399.98');
  });

  it('returns delivery fee as total for an empty item list', () => {
    const result = calculateOrderTotals([], new Prisma.Decimal('300'));

    expect(result.itemsSubtotal.toFixed(2)).toBe('0.00');
    expect(result.deliveryFee.toFixed(2)).toBe('300.00');
    expect(result.totalAmount.toFixed(2)).toBe('300.00');
  });

  it('calculates total with larger product prices', () => {
    const result = calculateOrderTotals(
      [
        { unitPrice: new Prisma.Decimal('32000'), quantity: 1 },
        { unitPrice: new Prisma.Decimal('5000'), quantity: 2 },
      ],
      new Prisma.Decimal('500'),
    );

    expect(result.itemsSubtotal.toFixed(2)).toBe('42000.00');
    expect(result.totalAmount.toFixed(2)).toBe('42500.00');
  });
});
