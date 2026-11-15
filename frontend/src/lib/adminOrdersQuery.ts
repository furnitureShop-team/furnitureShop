import type { GetOrdersParams, OrderStatus } from '@/types/order';

export type AdminOrdersQuery = Required<
  Pick<GetOrdersParams, 'page' | 'limit'>
> &
  Pick<GetOrdersParams, 'search' | 'status' | 'startDate' | 'endDate'>;

const allowedStatuses: OrderStatus[] = [
  'NEW',
  'PROCESSING',
  'DELIVERED',
  'CANCELED',
];

function readPositiveInteger(
  raw: string | null,
  fallback: number,
  max = Number.MAX_SAFE_INTEGER,
): number {
  if (raw === null || !/^\d+$/.test(raw)) return fallback;

  const value = Number(raw);

  return Number.isSafeInteger(value) && value >= 1 && value <= max
    ? value
    : fallback;
}

export function readAdminOrdersQuery(search: string): AdminOrdersQuery {
  const params = new URLSearchParams(search);
  const rawStatus = params.get('status');
  const searchText = params.get('search')?.trim();

  return {
    page: readPositiveInteger(params.get('page'), 1),
    limit: readPositiveInteger(params.get('limit'), 25, 100),
    search: searchText || undefined,
    status:
      rawStatus && allowedStatuses.includes(rawStatus as OrderStatus)
        ? (rawStatus as OrderStatus)
        : undefined,
    startDate: params.get('startDate') || undefined,
    endDate: params.get('endDate') || undefined,
  };
}

export function changeAdminOrdersQuery(
  current: AdminOrdersQuery,
  update: Partial<AdminOrdersQuery>,
): AdminOrdersQuery {
  const next = { ...current, ...update };

  if (
    next.limit !== current.limit ||
    next.search !== current.search ||
    next.status !== current.status ||
    next.startDate !== current.startDate ||
    next.endDate !== current.endDate
  ) {
    next.page = 1;
  }

  return next;
}

export function buildAdminOrdersHref(query: AdminOrdersQuery): string {
  const params = new URLSearchParams({
    page: String(query.page),
    limit: String(query.limit),
  });

  if (query.search) params.set('search', query.search);
  if (query.status) params.set('status', query.status);
  if (query.startDate) params.set('startDate', query.startDate);
  if (query.endDate) params.set('endDate', query.endDate);

  return `/admin/orders?${params.toString()}`;
}
