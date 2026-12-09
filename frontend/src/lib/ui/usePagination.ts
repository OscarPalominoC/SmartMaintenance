import { useEffect, useMemo, useState } from 'react';

/** Rows per page in the tables paged on the client (C-24). */
export const TABLE_PAGE_SIZE = 25;

/**
 * Client-side pages of an already loaded (and filtered) list (C-24). When the list
 * shrinks (a filter, a deletion) the page is clamped so it is never left empty.
 */
export function usePagination<T>(items: T[], size = TABLE_PAGE_SIZE) {
  const [page, setPage] = useState(1);
  const pages = Math.max(1, Math.ceil(items.length / size));
  useEffect(() => {
    if (page > pages) setPage(pages);
  }, [page, pages]);
  const current = Math.min(page, pages);
  const pageItems = useMemo(() => items.slice((current - 1) * size, current * size), [items, current, size]);
  return { page: current, pages, pageItems, setPage };
}
