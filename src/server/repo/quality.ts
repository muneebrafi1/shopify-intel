/**
 * Optional design-quality columns (Round 13). Older snapshots and the live
 * preview D1 may not have them yet, so every query that uses the flags first
 * asks here. Results are cached per process.
 */
import type { Ctx } from '../api/v1/context.ts';

const cache = new Map<string, boolean>();

async function hasColumn(ctx: Ctx, table: string, column: string): Promise<boolean> {
  const key = `${table}.${column}`;
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  const rows = await ctx.db.all<{ name: string }>(`PRAGMA table_info(${table})`);
  const ok = rows.some((r) => r.name === column);
  cache.set(key, ok);
  return ok;
}

/** True when store/section featured, score, hidden and phash columns exist. */
export async function hasQualityFlags(ctx: Ctx): Promise<boolean> {
  const [a, b] = await Promise.all([
    hasColumn(ctx, 'stores', 'is_featured'),
    hasColumn(ctx, 'sections', 'is_hidden'),
  ]);
  return a && b;
}

/** Hide near-duplicate or low-quality section crops when the flag column exists. */
export const SECTION_VISIBLE = 'COALESCE(s.is_hidden, 0) = 0';
