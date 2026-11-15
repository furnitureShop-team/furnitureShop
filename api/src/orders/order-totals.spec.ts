import { describe, expect, it } from 'vitest';
import { Prisma } from '@prisma/client';
import { calculateOrderTotal } from './order-totals.js';

describe('calculateOrderTotal', () => {
  it('includes delivery fee in totalAmount', () => {
    const result = calculateOrderTotal(
      [
        {
          unitPrice: new Prisma.Decimal('32000'),
          quantity: 1,
        },
        {
          unitPrice: new Prisma.Decimal('5000'),
          quantity: 2,
        },
      ],
      new Prisma.Decimal('500'),
    );

    expect(result.toFixed(2)).toBe('42500.00');
  });

  it('calculates total with free delivery', () => {
    const result = calculateOrderTotal(
      [
        {
          unitPrice: new Prisma.Decimal('199.99'),
          quantity: 2,
        },
      ],
      new Prisma.Decimal(0),
    );

    expect(result.toFixed(2)).toBe('399.98');
  });

  it('returns delivery fee for an empty item list', () => {
    const result = calculateOrderTotal([], new Prisma.Decimal('300'));

    expect(result.toFixed(2)).toBe('300.00');
  });
});
