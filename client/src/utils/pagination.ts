export const hasMorePages = (page: number, limit: number, total: number): boolean =>
  limit > 0 && page * limit < total;

export const remainingItems = (page: number, limit: number, total: number): number =>
  Math.max(total - page * limit, 0);
