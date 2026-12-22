import type { CreateOrderDto } from '@/services/orders.service';
import type {
  CustomerOrder,
  DeliveryFeeStatus,
  DeliveryMethod,
  PaymentMethod,
} from '@/types/order';

export interface CheckoutOrderInput {
  customerName: string;
  customerPhone: string;
  deliveryAddress: string;
  deliveryMethod: DeliveryMethod;
  paymentMethod: PaymentMethod;
  items: CreateOrderDto['items'];
}

export function buildCreateOrderPayload(
  input: CheckoutOrderInput,
): CreateOrderDto {
  const address = input.deliveryAddress.trim();

  return {
    customerName: input.customerName.trim(),
    customerPhone: input.customerPhone.trim(),
    paymentMethod: input.paymentMethod,
    deliveryMethod: input.deliveryMethod,
    ...(input.deliveryMethod === 'COURIER' && address
      ? { deliveryAddress: address }
      : {}),
    items: input.items.map(({ productId, quantity }) => ({
      productId,
      quantity,
    })),
  };
}

export function getFiniteOrderAmount(value: string | number): number | null {
  const amount = Number(value);
  return Number.isFinite(amount) ? amount : null;
}

export function getOrderLineTotal(item: {
  unitPrice: string | number;
  quantity: number;
}): number | null {
  const unitPrice = getFiniteOrderAmount(item.unitPrice);
  if (
    unitPrice === null ||
    !Number.isSafeInteger(item.quantity) ||
    item.quantity < 1
  ) {
    return null;
  }
  return unitPrice * item.quantity;
}

export interface OrderPriceSummaryValues {
  subtotal: number | null;
  deliveryFee: number | null;
  deliveryFeeStatus: DeliveryFeeStatus | null;
  totalAmount: number | null;
  currency?: string;
}

export function getOrderPriceSummary(
  order: Pick<
    CustomerOrder,
    'totalAmount' | 'deliveryFee' | 'deliveryFeeStatus' | 'currency'
  >,
): OrderPriceSummaryValues {
  const totalAmount = getFiniteOrderAmount(order.totalAmount);
  const deliveryFee = getFiniteOrderAmount(order.deliveryFee);

  const subtotal =
    totalAmount !== null && deliveryFee !== null
      ? (Math.round(totalAmount * 100) - Math.round(deliveryFee * 100)) / 100
      : null;

  return {
    subtotal,
    deliveryFee,
    deliveryFeeStatus: order.deliveryFeeStatus,
    totalAmount,
    currency: order.currency,
  };
}

export function getOrderApiErrorMessage(
  error: unknown,
  fallback: string,
): string {
  if (!error || typeof error !== 'object' || !('response' in error)) {
    return fallback;
  }

  const response = error.response;
  if (!response || typeof response !== 'object' || !('data' in response)) {
    return fallback;
  }

  const data = response.data;
  if (!data || typeof data !== 'object' || !('message' in data)) {
    return fallback;
  }

  const message = data.message;
  if (typeof message === 'string' && message.trim()) {
    return message.trim();
  }
  if (Array.isArray(message)) {
    const messages = message.filter(
      (item): item is string =>
        typeof item === 'string' && Boolean(item.trim()),
    );
    if (messages.length) return messages.join(' ');
  }

  return fallback;
}
