export type AdminProductsStatus = 'all' | 'active' | 'inactive';

export interface AdminProductsQuery {
  page: number;
  limit: number;
  status: AdminProductsStatus;
}

function readPositiveInteger(
  raw: string | null,
  fallback: number,
  max = Number.MAX_SAFE_INTEGER,
): number {
  if (raw === null || !/^\d+$/.test(raw)) {
    return fallback;
  }

  const value = Number(raw);

  return Number.isSafeInteger(value) && value >= 1 && value <= max
    ? value
    : fallback;
}

export function readAdminProductsQuery(search: string): AdminProductsQuery {
  const params = new URLSearchParams(search);
  const status = params.get('status');

  return {
    page: readPositiveInteger(params.get('page'), 1),
    limit: readPositiveInteger(params.get('limit'), 25, 100),
    status: status === 'active' || status === 'inactive' ? status : 'all',
  };
}

export function changeAdminProductsQuery(
  current: AdminProductsQuery,
  update: Partial<AdminProductsQuery>,
): AdminProductsQuery {
  const next = { ...current, ...update };

  if (next.limit !== current.limit || next.status !== current.status) {
    next.page = 1;
  }

  return next;
}

export function buildAdminProductsHref(query: AdminProductsQuery): string {
  const params = new URLSearchParams({
    page: String(query.page),
    limit: String(query.limit),
  });

  if (query.status !== 'all') {
    params.set('status', query.status);
  }

  return `/admin/products?${params.toString()}`;
}

export function getValidAdminProductsPage(
  requestedPage: number,
  totalPages: number,
): number {
  return Math.min(requestedPage, Math.max(1, totalPages));
}
