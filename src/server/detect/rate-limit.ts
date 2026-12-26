/**
 * How many live checks one visitor can start: a fixed one-hour window, counted in the table the
 * MCP server already uses (mcp_rate_limits). Only a salted hash of the address is stored, and
 * only when a store is really opened; answers from our own data or the cache cost nothing.
 *
 * The table's `bucket` is a minute number and /mcp deletes buckets older than two minutes, so an
 * hour is filed under the minute it ends: it is never pruned while it still counts.
 */
import { sha256, toHex } from '../auth/crypto.ts';
import type { Db } from '../db/types.ts';

export const LIVE_CHECKS_PER_HOUR = 20;
const DEV_SALT = 'dev-only-detect-ip-salt';

/** One household or office has a whole IPv6 /64, so that is what we count. */
export function rateKey(ip: string): string {
  if (!ip.includes(':') || /^::ffff:\d+\.\d+\.\d+\.\d+$/i.test(ip))
    return ip.replace(/^::ffff:/i, '');
  const [head = '', tail] = ip.toLowerCase().split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const missing = tail === undefined ? 0 : Math.max(0, 8 - left.length - right.length);
  const groups = [...left, ...Array<string>(missing).fill('0'), ...right];
  return `${groups
    .slice(0, 4)
    .map((g) => g.replace(/^0+(?=.)/, ''))
    .join(':')}::/64`;
}

export interface CheckAllowance {
  allowed: boolean;
  /** Seconds until the next window opens (0 when allowed). */
  retryAfter: number;
}

export async function takeLiveCheck(
  db: Db,
  ip: string | null,
  opts: { salt?: string | undefined; now?: Date; limit?: number } = {},
): Promise<CheckAllowance> {
  const limit = opts.limit ?? LIVE_CHECKS_PER_HOUR;
  const seconds = Math.floor((opts.now ?? new Date()).getTime() / 1000);
  const bucket = (Math.floor(seconds / 3600) + 1) * 60;
  const digest = await sha256(`detect:${opts.salt || DEV_SALT}:${ip ? rateKey(ip) : 'unknown'}`);
  const row = await db.first<{ count: number }>(
    `INSERT INTO mcp_rate_limits (ip_hash, bucket, count) VALUES (?, ?, 1)
     ON CONFLICT (ip_hash, bucket) DO UPDATE SET count = MIN(count + 1, ?)
     RETURNING count`,
    [toHex(digest).slice(0, 32), bucket, limit + 1],
  );
  const count = row?.count ?? 1;
  if (count === 1)
    await db.run('DELETE FROM mcp_rate_limits WHERE bucket < ?', [Math.floor(seconds / 60) - 2]);
  const allowed = count <= limit;
  return { allowed, retryAfter: allowed ? 0 : Math.max(1, bucket * 60 - seconds) };
}
