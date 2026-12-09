import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';
import { TransferQuantityDto } from './transfer-quantity.dto.js';

const validPayload = {
  productId: '00000000-0000-4000-8000-000000000001',
  sourceWarehouseId: '00000000-0000-4000-8000-000000000002',
  destinationWarehouseId: '00000000-0000-4000-8000-000000000003',
};

describe('TransferQuantityDto', () => {
  it('accepts a valid transfer quantity', async () => {
    const dto = Object.assign(new TransferQuantityDto(), {
      ...validPayload,
      quantity: 2,
    });

    await expect(validate(dto)).resolves.toHaveLength(0);
  });

  it.each([0, 1.5, 501])('rejects quantity %s', async (quantity) => {
    const dto = Object.assign(new TransferQuantityDto(), {
      ...validPayload,
      quantity,
    });

    const errors = await validate(dto);

    expect(errors.some((error) => error.property === 'quantity')).toBe(true);
  });
});
