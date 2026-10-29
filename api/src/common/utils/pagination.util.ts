export interface PaginationQuery {
  page: number;
  limit: number;
}

export function getPaginationArgs({ page, limit }: PaginationQuery) {
  return {
    skip: (page - 1) * limit,
    take: limit,
  };
}

export function createPaginatedResult<T>(
  data: T[],
  total: number,
  { page, limit }: PaginationQuery,
) {
  return {
    data,
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
  };
}
