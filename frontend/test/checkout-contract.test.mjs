import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildCreateOrderPayload,
  getFiniteOrderAmount,
  getOrderApiErrorMessage,
  getOrderLineTotal,
} from '../src/lib/checkoutContract.ts';

const baseOrder = {
  customerName: '  Ruslan  ',
  customerPhone: ' +996700123456 ',
  deliveryAddress: ' Bishkek, 10 Kievskaya ',
  deliveryMethod: 'COURIER',
  paymentMethod: 'CASH_ON_DELIVERY',
  items: [{ productId: 'product-1', quantity: 2 }],
};

test('courier checkout sends the API methods, trimmed address and product quantities', () => {
  assert.deepEqual(buildCreateOrderPayload(baseOrder), {
    customerName: 'Ruslan',
    customerPhone: '+996700123456',
    deliveryAddress: 'Bishkek, 10 Kievskaya',
    deliveryMethod: 'COURIER',
    paymentMethod: 'CASH_ON_DELIVERY',
    items: [{ productId: 'product-1', quantity: 2 }],
  });
});

test('pickup checkout omits a stale courier address', () => {
  const payload = buildCreateOrderPayload({
    ...baseOrder,
    deliveryMethod: 'PICKUP',
  });
  assert.equal(payload.deliveryMethod, 'PICKUP');
  assert.equal('deliveryAddress' in payload, false);
});

test('confirmation amounts use the API unitPrice, quantity and totalAmount fields', () => {
  assert.equal(getOrderLineTotal({ unitPrice: '125.50', quantity: 2 }), 251);
  assert.equal(getFiniteOrderAmount('251.00'), 251);
  assert.equal(
    getOrderLineTotal({ unitPrice: 'not-a-price', quantity: 2 }),
    null,
  );
  assert.equal(getFiniteOrderAmount('NaN'), null);
});

test('API validation messages are surfaced and missing details use the fallback', () => {
  assert.equal(
    getOrderApiErrorMessage(
      {
        response: { data: { message: ['Invalid phone', 'Address required'] } },
      },
      'Fallback',
    ),
    'Invalid phone Address required',
  );
  assert.equal(
    getOrderApiErrorMessage(new Error('offline'), 'Fallback'),
    'Fallback',
  );
});
