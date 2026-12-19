export type Page<T> = {
  items: T[];
  page: number;
  pageCount: number;
};

/** Slices `items` into one page and clamps the page number to a page that exists. */
export function paginate<T>(items: readonly T[], page: number, pageSize: number): Page<T> {
  const size = Math.max(1, Math.floor(pageSize) || 1);
  const pageCount = Math.max(1, Math.ceil(items.length / size));
  const current = Math.min(Math.max(1, Math.floor(page) || 1), pageCount);
  const offset = (current - 1) * size;
  return { items: items.slice(offset, offset + size), page: current, pageCount };
}
