/**
 * The theme detector's one entry point: a typed address in, an outcome out.
 *
 *   address → owner opted out? → do we know the store? → cached live check → allowance → visit
 *
 * Nothing a visitor checks is written to the catalogue. A live outcome is kept in the edge cache
 * for a few hours (by store address, without anything about the visitor), so a popular store is
 * opened once, not once per visitor.
 */
import type { Db } from '../db/types.ts';
import type { CompiledRules } from '../crawl/html-detect.ts';
import { canonicalStoreDomain } from '../../lib/store-aliases.ts';
import { bareHost, hostAndParents, parseStoreAddress, type AddressProblem } from './address.ts';
import { readStorePage, type FetchFailure, type FetchLimits } from './fetch-store.ts';
import { readPage, type PageReading } from './read-page.ts';
import { takeLiveCheck } from './rate-limit.ts';

export type LiveOutcome = {
  /** The host that answered, after redirects, without www. */
  domain: string;
  checked_at: string;
} & (
  | { status: 'read'; reading: Exclude<PageReading, { kind: 'bot-check' }>; truncated: boolean }
  | { status: 'failed'; reason: FetchFailure; http_status: number | null }
);

export type CheckResult =
  | { kind: 'invalid'; problem: AddressProblem; hint: string | null }
  /** The owner asked us not to show the store. Nothing else is said about it. */
  | { kind: 'opted-out'; domain: string }
  /** In the catalogue: the page reads it through the API. */
  | { kind: 'known'; domain: string }
  | { kind: 'busy'; domain: string; retryAfter: number }
  | {
      kind: 'live';
      /** What the visitor asked for (outcome.domain is where it led). */
      asked: string;
      outcome: LiveOutcome;
      /** The store is in the catalogue under this domain. */
      known: string | null;
    };

export interface OutcomeCache {
  get(domain: string): Promise<LiveOutcome | null>;
  put(domain: string, outcome: LiveOutcome, ttlSeconds: number): Promise<void>;
}

export interface CheckDeps {
  db: Db;
  fetcher: typeof fetch;
  /** Our own origin (user agent contact page). */
  site: string;
  /** Hosts that are us: never fetched. */
  ownHosts: readonly string[];
  rules: () => Promise<CompiledRules | null>;
  cache?: OutcomeCache | null;
  ip: string | null;
  salt?: string | undefined;
  now?: () => Date;
  limits?: Partial<FetchLimits>;
  checksPerHour?: number;
}

const HOUR = 3600;
/** How long a live outcome is reused. Failures that may pass are tried again sooner. */
export const outcomeTtl = (o: LiveOutcome): number => {
  if (o.status === 'read') return 6 * HOUR;
  return o.reason === 'robots' || o.reason === 'bot-check' ? HOUR : 10 * 60;
};

interface Standing {
  opted_out: number;
  /** Removal request that asks us not to photograph the store: we do not visit it either. */
  no_visit: number;
  known: string | null;
}

/** What our records say about a host. Parents count: opting out brand.com covers shop.brand.com. */
export async function standingOf(db: Db, host: string): Promise<Standing> {
  const exact = canonicalStoreDomain(host) ?? bareHost(host);
  // The store's main address counts as well: graza.co is kept out when graza.com asked for it.
  const names = JSON.stringify([...new Set([...hostAndParents(host), ...hostAndParents(exact)])]);
  const row = await db.first<Standing>(
    `SELECT
       EXISTS (SELECT 1 FROM store_tombstones WHERE domain IN (SELECT value FROM json_each(?1)))
         OR EXISTS (SELECT 1 FROM stores WHERE status = 'opted_out'
                    AND domain IN (SELECT value FROM json_each(?1))) AS opted_out,
       EXISTS (SELECT 1 FROM capture_blocks
               WHERE domain IN (SELECT value FROM json_each(?1))) AS no_visit,
       (SELECT domain FROM stores WHERE domain = ?2 AND status = 'active') AS known`,
    [names, exact],
  );
  return row ?? { opted_out: 0, no_visit: 0, known: null };
}

export async function checkStore(
  input: string,
  opts: { fresh?: boolean },
  deps: CheckDeps,
): Promise<CheckResult> {
  const address = parseStoreAddress(input, deps.ownHosts);
  if (!address.ok) return { kind: 'invalid', problem: address.problem, hint: address.hint ?? null };

  const asked = bareHost(address.host);
  const standing = await standingOf(deps.db, address.host);
  if (standing.opted_out) return { kind: 'opted-out', domain: asked };
  if (standing.known && (!opts.fresh || standing.no_visit))
    return { kind: 'known', domain: standing.known };

  const now = deps.now ?? (() => new Date());
  const live = async (outcome: LiveOutcome): Promise<CheckResult> => {
    if (outcome.domain === asked) return { kind: 'live', asked, outcome, known: standing.known };
    // The address led to another one: that owner's wishes count too.
    const there = await standingOf(deps.db, outcome.domain);
    if (there.opted_out) return { kind: 'opted-out', domain: asked };
    return { kind: 'live', asked, outcome, known: there.known ?? standing.known };
  };

  if (standing.no_visit)
    return live({
      domain: asked,
      checked_at: now().toISOString(),
      status: 'failed',
      reason: 'no-visit',
      http_status: null,
    });

  const cached = (await deps.cache?.get(asked).catch(() => null)) ?? null;
  // "Try again" after a failure really tries again; a good answer is kept.
  if (cached && !(opts.fresh && cached.status === 'failed')) return live(cached);

  const allowance = await takeLiveCheck(deps.db, deps.ip, {
    salt: deps.salt,
    now: now(),
    ...(deps.checksPerHour === undefined ? {} : { limit: deps.checksPerHour }),
  });
  if (!allowance.allowed) return { kind: 'busy', domain: asked, retryAfter: allowance.retryAfter };

  const outcome = await visit(address.host, deps, now);
  // Known in the edge cache only; never written to the catalogue.
  if (!(outcome.status === 'failed' && outcome.reason === 'no-visit'))
    await deps.cache?.put(asked, outcome, outcomeTtl(outcome)).catch(() => {});
  return live(outcome);
}

async function visit(host: string, deps: CheckDeps, now: () => Date): Promise<LiveOutcome> {
  let refused: string | null = null;
  const options = {
    fetcher: deps.fetcher,
    site: deps.site,
    ownHosts: deps.ownHosts,
    ...(deps.limits ? { limits: deps.limits } : {}),
    mayVisit: async (target: string) => {
      if (bareHost(target) === bareHost(host)) return true;
      const s = await standingOf(deps.db, target);
      const ok = !s.opted_out && !s.no_visit;
      if (!ok) refused = bareHost(target);
      return ok;
    },
  };
  let page = await readStorePage(host, options);
  // Some stores only answer at www.
  if (!page.ok && page.reason === 'unreachable' && host.split('.').length === 2)
    page = await readStorePage(`www.${host}`, options);

  const checked_at = now().toISOString();
  const failed = (reason: FetchFailure, status?: number): LiveOutcome => ({
    domain: refused ?? bareHost(host),
    checked_at,
    status: 'failed',
    reason,
    http_status: status ?? null,
  });
  if (!page.ok) return failed(page.reason, page.status);
  const reading = readPage(page, await deps.rules().catch(() => null));
  if (reading.kind === 'bot-check') return failed('bot-check');
  return {
    domain: bareHost(new URL(page.url).hostname),
    checked_at,
    status: 'read',
    reading,
    truncated: page.truncated,
  };
}
