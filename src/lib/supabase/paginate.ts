import type { PostgrestError } from "@supabase/supabase-js";

export const SUPABASE_PAGE_SIZE = 1000;
export const SUPABASE_IN_CHUNK_SIZE = 200;

export function chunkArray<T>(
  items: readonly T[],
  size: number = SUPABASE_IN_CHUNK_SIZE
): T[][] {
  if (items.length === 0) return [];
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

export interface PaginatedQueryResult<T> {
  data: T[];
  error: PostgrestError | null;
}

/**
 * Fetches all rows across PostgREST's default 1,000-row cap using `.range()`.
 * Callers should include a deterministic `.order(...)` ending on a unique
 * column (e.g. `id` or `discord_id`) so page offsets cannot drift.
 */
export async function fetchAllRows<T>(
  buildPageQuery: (
    from: number,
    to: number
  ) => PromiseLike<{ data: T[] | null; error: PostgrestError | null }>,
  pageSize: number = SUPABASE_PAGE_SIZE
): Promise<PaginatedQueryResult<T>> {
  const all: T[] = [];
  let offset = 0;

  while (true) {
    const { data, error } = await buildPageQuery(offset, offset + pageSize - 1);
    if (error) {
      return { data: all, error };
    }
    const batch = data ?? [];
    all.push(...batch);
    if (batch.length < pageSize) {
      break;
    }
    offset += pageSize;
  }

  return { data: all, error: null };
}
