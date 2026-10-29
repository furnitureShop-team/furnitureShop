export type OrderStatus =
  | "NEW"
  | "PROCESSING"
  | "DELIVERED"
  | "CANCELED";

export type PaymentMethod =
  | "CASH_ON_DELIVERY"
  | "MBANK"
  | "O_DENGI"
  | "ELKART"
  | "BANK_TRANSFER";

export type DeliveryMethod =
  | "COURIER"
  | "PICKUP";

export type OrderUserType =
  | "INDIVIDUAL"
  | "COMPANY";

export interface AdminOrder {
  id: string;
  status: OrderStatus;
  paymentMethod: PaymentMethod;
  deliveryMethod: DeliveryMethod;

  userId: string | null;

  customerName: string;
  customerPhone: string;
  customerEmail: string | null;

  userType: OrderUserType;
  companyName: string | null;
  inn: string | null;
  okpo: string | null;

  deliveryAddress: string | null;
  comment: string | null;

  totalAmount: string | number;
  deliveryFee: string | number;
  currency: string;

  createdAt: string;
  updatedAt: string;
}

export interface CustomerOrder {
  id: string;
  status: OrderStatus;
  paymentMethod: PaymentMethod;
  deliveryMethod: DeliveryMethod;
  totalAmount: string | number;
  currency: string;
  createdAt: string;
  items: Array<{
    productName: string;
    productSlug: string;
    unitPrice: string | number;
    quantity: number;
  }>;
}
