import { OrderStatus } from '@prisma/client';

export const ORDER_STATUS_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  NEW:        ['PROCESSING', 'CANCELED'],
  PROCESSING: ['DELIVERED', 'CANCELED'],
  DELIVERED:  [],
  CANCELED:   [],
};

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return ORDER_STATUS_TRANSITIONS[from]?.includes(to) ?? false;
}