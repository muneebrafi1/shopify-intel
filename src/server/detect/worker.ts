/**
 * Worker-bound wiring for checkStore: D1, the crawl rules in R2, the edge cache and the real
 * fetch. Everything it wires is tested on its own with injected parts (tests/unit/detect*.ts).
 */
import { env } from 'cloudflare:workers';
import { SITE_DOMAIN } from '../../config/site.ts';
import { compileRules, type CompiledRules, type CrawlRules } from '../crawl/html-detect.ts';
import { RULES_KEY } from '../crawl/scheduled.ts';
import { d1Db } from '../db/d1.ts';
import { checkStore, type CheckResult, type LiveOutcome, type OutcomeCache } from './check.ts';

let rulesMemo: Promise<CompiledRules | null> | null = null;
/** The crawler's app rules. Null when they have not been uploaded: then only the theme is read. */
export function loadRules(): Promise<CompiledRules | null> {
  rulesMemo ??= (async () => {
    const file = await env.MEDIA?.get(RULES_KEY);
    return file ? compileRules(JSON.parse(await file.text()) as CrawlRules) : null;
  })().catch(() => null);
  const memo = rulesMemo;
  void memo.then((rules) => {
    // Missing rules are looked for again on the next check.
    if (!rules && rulesMemo === memo) rulesMemo = null;
  });
  return memo;
}

const BUILD = String(import.meta.env.VITRINE_BUILD ?? '0');
const cacheUrl = (domain: string) =>
  `https://detect.vitrine.internal/${BUILD}/${encodeURIComponent(domain)}`;

const edgeCache: OutcomeCache = {
  async get(domain) {
    const hit = await caches.default.match(cacheUrl(domain));
    return hit ? ((await hit.json()) as LiveOutcome) : null;
  },
  async put(domain, outcome, ttlSeconds) {
    await caches.default.put(
      cacheUrl(domain),
      new Response(JSON.stringify(outcome), {
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': `public, max-age=${ttlSeconds}`,
        },
      }),
    );
  },
};

export async function checkStoreOnWorker(
  input: string,
  opts: { fresh: boolean; url: URL; site: URL; request: Request },
): Promise<CheckResult> {
  // Dev only: a few made-up stores under *.detector-demo.com, so every answer can be looked at
  // without the network. The import disappears from production builds.
  const demo = import.meta.env.DEV ? await import('./dev-stores.ts') : null;
  return checkStore(
    input,
    { fresh: opts.fresh },
    {
      db: d1Db(env.DB),
      fetcher: demo ? demo.withDemoStores(fetch) : (url, init) => fetch(url, init),
      site: opts.site.href,
      ownHosts: [opts.url.hostname, opts.site.hostname, SITE_DOMAIN],
      rules: async () => (await loadRules()) ?? demo?.demoRules() ?? null,
      cache: import.meta.env.DEV ? null : edgeCache,
      ip: opts.request.headers.get('CF-Connecting-IP'),
      salt: env.IP_HASH_SALT,
      ...(import.meta.env.DEV ? { checksPerHour: 100_000 } : {}),
    },
  );
}
