import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { optOutStore } from '../../src/server/repo/opt-out.ts';
import { checkMcpRateLimit } from '../../src/server/mcp/rate-limit.ts';
import { appPagesFor } from '../../src/server/detect/apps.ts';
import {
  checkStore,
  outcomeTtl,
  type CheckDeps,
  type LiveOutcome,
} from '../../src/server/detect/check.ts';
import { PAGES, demoRules, htmlResponse } from '../../src/server/detect/dev-stores.ts';
import { addressMessage, busyMessage, failureMessage } from '../../src/server/detect/messages.ts';
import { rateKey, takeLiveCheck } from '../../src/server/detect/rate-limit.ts';
import { buildView, pickTryStores } from '../../src/components/detector/view.ts';
import { FIXED_NOW, setup } from './helpers/db.ts';

const { db, api } = setup();
afterAll(() => db.close());

const count = async (table: string) =>
  (await db.first<{ n: number }>(`SELECT COUNT(*) AS n FROM ${table}`))!.n;

/** A web where every host answers with `html`, except the ones listed. */
function web(html: string, special: Record<string, () => Response> = {}) {
  return vi.fn(async (input: string | URL | Request) => {
    const url = new URL(String(input));
    if (url.pathname === '/robots.txt') return new Response('', { status: 404 });
    return special[url.hostname]?.() ?? htmlResponse(html);
  });
}
const memoryCache = () => {
  const store = new Map<string, LiveOutcome>();
  return {
    store,
    get: async (d: string) => store.get(d) ?? null,
    put: async (d: string, o: LiveOutcome) => void store.set(d, o),
  };
};
const deps = (fetcher: ReturnType<typeof web>, over: Partial<CheckDeps> = {}): CheckDeps => ({
  db,
  fetcher: fetcher as unknown as typeof fetch,
  site: 'https://vitrine.example',
  ownHosts: ['vitrine.example'],
  rules: async () => demoRules(),
  cache: null,
  ip: '203.0.113.9',
  salt: 'salt',
  now: () => FIXED_NOW,
  ...over,
});
const pages = (slugs: string[]) => appPagesFor(db, slugs);

beforeEach(async () => {
  await db.run('DELETE FROM mcp_rate_limits');
});

describe('checkStore', () => {
  it('answers from our own data without opening the store', async () => {
    const fetcher = web(PAGES.dawn);
    for (const input of ['youngla.com', 'https://www.YoungLA.com/products/x'])
      expect(await checkStore(input, {}, deps(fetcher))).toEqual({
        kind: 'known',
        domain: 'youngla.com',
      });
    // A hidden alias leads to the store we keep.
    expect(await checkStore('graza.co', {}, deps(fetcher))).toMatchObject({ domain: 'graza.com' });
    expect(fetcher).not.toHaveBeenCalled();
    expect(await count('mcp_rate_limits')).toBe(0);
  });

  it('opens a store we know only when asked to look again', async () => {
    const fetcher = web(PAGES.dawn);
    const r = await checkStore('youngla.com', { fresh: true }, deps(fetcher));
    expect(r).toMatchObject({ kind: 'live', asked: 'youngla.com', known: 'youngla.com' });
    expect(fetcher).toHaveBeenCalled();
  });

  it('opens an unknown store once and writes nothing about it to the database', async () => {
    const before = await Promise.all(['stores', 'scans', 'store_themes', 'store_apps'].map(count));
    const fetcher = web(PAGES.renamed);
    const cache = memoryCache();
    const r = await checkStore('new-store.com', {}, deps(fetcher, { cache }));
    expect(r).toMatchObject({ kind: 'live', known: null, outcome: { status: 'read' } });
    const calls = fetcher.mock.calls.length;
    await checkStore('https://www.new-store.com/', {}, deps(fetcher, { cache }));
    expect(fetcher.mock.calls.length).toBe(calls);
    expect(await Promise.all(['stores', 'scans', 'store_themes', 'store_apps'].map(count))).toEqual(
      before,
    );
    // The allowance row holds a hash, not the address of the visitor or the store.
    const rows = JSON.stringify(await db.all('SELECT * FROM mcp_rate_limits'));
    expect(rows).not.toContain('203.0.113.9');
    expect(rows).not.toContain('new-store');
    expect(JSON.stringify([...cache.store])).not.toContain('203.0.113.9');
  });

  it('tries www. when the bare address does not answer', async () => {
    const down = () => {
      throw new TypeError('fetch failed');
    };
    const r = await checkStore('only-www.com', {}, deps(web(PAGES.dawn, { 'only-www.com': down })));
    expect(r).toMatchObject({ outcome: { domain: 'only-www.com', status: 'read' } });
  });

  it('tries a failed check again when asked, but keeps a good answer', async () => {
    const cache = memoryCache();
    const failing = deps(web('', { 'flaky.com': () => new Response('', { status: 500 }) }), {
      cache,
    });
    await checkStore('flaky.com', {}, failing);
    const fetcher = web(PAGES.dawn);
    expect(await checkStore('flaky.com', {}, deps(fetcher, { cache }))).toMatchObject({
      outcome: { status: 'failed', reason: 'http-error' },
    });
    expect(await checkStore('flaky.com', { fresh: true }, deps(fetcher, { cache }))).toMatchObject({
      outcome: { status: 'read' },
    });
    const calls = fetcher.mock.calls.length;
    await checkStore('flaky.com', { fresh: true }, deps(fetcher, { cache }));
    expect(fetcher.mock.calls.length).toBe(calls);
  });

  it('keeps reading the theme when the app rules are missing', async () => {
    const r = await checkStore(
      'no-rules.com',
      {},
      deps(web(PAGES.dawn), { rules: async () => null }),
    );
    expect(r).toMatchObject({
      outcome: { reading: { apps: null, theme: { schema_name: 'Dawn' } } },
    });
    const view = await buildView(api, pages, r, 'no-rules.com');
    expect(view).toMatchObject({ kind: 'answer', appsState: 'no-rules', jobs: [] });
  });

  it('stops at 20 live checks an hour per visitor', async () => {
    const d = deps(web(PAGES.dawn));
    for (let i = 0; i < 20; i++)
      expect((await checkStore(`store-${i}.com`, {}, d)).kind, String(i)).toBe('live');
    const busy = await checkStore('store-21.com', {}, d);
    expect(busy).toMatchObject({ kind: 'busy', retryAfter: 3600 });
    expect(await buildView(api, pages, busy, 'x')).toMatchObject({ httpStatus: 429 });
    // Known stores still open, and so does another visitor's check.
    expect((await checkStore('youngla.com', {}, d)).kind).toBe('known');
    expect((await checkStore('store-21.com', {}, { ...d, ip: '198.51.100.7' })).kind).toBe('live');
  });
});

describe('owners who asked to be left out', () => {
  it('shows nothing and visits nothing, whatever way the store is reached', async () => {
    await optOutStore(db, 'tentree.com', { reason: 'test' });
    await db.run(
      "INSERT INTO store_tombstones (domain, reason, created_at) VALUES ('gone-brand.com', 'x', ?)",
      [FIXED_NOW.toISOString()],
    );
    const fetcher = web(PAGES.dawn);
    // graza.co is a second address of graza.com (data/curation/store-aliases.json).
    await db.run(
      "INSERT INTO store_tombstones (domain, reason, created_at) VALUES ('graza.com', 'x', ?)",
      [FIXED_NOW.toISOString()],
    );
    for (const input of [
      'gone-brand.com',
      'www.gone-brand.com/x',
      'shop.gone-brand.com',
      'gone-brand.com.',
      'graza.co',
    ])
      for (const fresh of [false, true])
        expect((await checkStore(input, { fresh }, deps(fetcher))).kind, input).toBe('opted-out');
    expect(fetcher).not.toHaveBeenCalled();

    const redirecting = web(PAGES.dawn, {
      'short.com': () =>
        new Response(null, { status: 301, headers: { Location: 'https://gone-brand.com./' } }),
    });
    const r = await checkStore('short.com', {}, deps(redirecting));
    expect(r).toEqual({ kind: 'opted-out', domain: 'short.com' });
    expect(redirecting.mock.calls.some(([u]) => String(u).includes('gone-brand'))).toBe(false);

    const view = await buildView(api, pages, r, 'short.com');
    expect(JSON.stringify(view)).not.toContain('gone-brand');
    expect(view).toMatchObject({ kind: 'problem', matches: [] });
  });

  it('does not open a store that asked not to be photographed', async () => {
    const at = FIXED_NOW.toISOString();
    await db.run(
      `INSERT INTO capture_blocks (domain, scope, reason, created_at, updated_at)
       VALUES ('quiet-brand.com', 'screenshots', 'removal-request', ?1, ?1),
              ('youngla.com', 'screenshots', 'removal-request', ?1, ?1)`,
      [at],
    );
    const fetcher = web(PAGES.dawn);
    expect(await checkStore('quiet-brand.com', {}, deps(fetcher))).toMatchObject({
      outcome: { status: 'failed', reason: 'no-visit' },
    });
    expect((await checkStore('youngla.com', { fresh: true }, deps(fetcher))).kind).toBe('known');
    expect(fetcher).not.toHaveBeenCalled();
    await db.run('DELETE FROM capture_blocks');
  });
});

describe('the allowance', () => {
  it('shares the MCP table without losing or adding counts', async () => {
    const now = new Date('2026-11-17T12:10:00Z');
    for (let i = 0; i < 3; i++) await takeLiveCheck(db, '203.0.113.9', { now, limit: 3 });
    // A new MCP window prunes old buckets; the running hour must survive it.
    const later = new Date('2026-11-17T12:50:00Z');
    await checkMcpRateLimit(db, '192.0.2.1', { now: later });
    expect(await takeLiveCheck(db, '203.0.113.9', { now: later, limit: 3 })).toEqual({
      allowed: false,
      retryAfter: 600,
    });
    // And the detector's own pruning leaves current MCP windows alone.
    await takeLiveCheck(db, '192.0.2.200', { now: later });
    const mcp = await checkMcpRateLimit(db, '192.0.2.1', { now: later });
    expect(mcp.remaining).toBe(58);
    const nextHour = new Date('2026-11-17T13:00:00Z');
    expect((await takeLiveCheck(db, '203.0.113.9', { now: nextHour, limit: 3 })).allowed).toBe(
      true,
    );
  });

  it('counts an IPv6 network as one visitor', () => {
    expect(rateKey('2001:db8:1:2:aaaa::1')).toBe(rateKey('2001:0db8:0001:0002:bbbb:1:2:3'));
    expect(rateKey('2001:db8:1:2::1')).not.toBe(rateKey('2001:db8:1:3::1'));
    expect(rateKey('::ffff:203.0.113.9')).toBe('203.0.113.9');
    expect(rateKey('203.0.113.9')).toBe('203.0.113.9');
  });

  it('keeps answers longer than failures', () => {
    const failed = (reason: 'timeout' | 'robots') =>
      outcomeTtl({ domain: 'a.com', checked_at: '', status: 'failed', reason, http_status: null });
    expect(failed('timeout')).toBeLessThan(failed('robots'));
  });
});

describe('buildView', () => {
  const live = async (host: string, html: string) =>
    buildView(api, pages, await checkStore(host, {}, deps(web(html))), host);

  it('names the theme, its price and the apps by job', async () => {
    const v = await live('fresh-find.com', PAGES.dawn);
    if (v.kind !== 'answer') throw new Error(v.kind);
    expect(v.headline).toBe('fresh-find.com runs Dawn');
    expect(v.summary[0]).toBe('Dawn is a free theme by Shopify.');
    expect(v.tags[0]).toEqual({ label: 'Theme', value: 'Dawn 15.2.0', href: '/themes/dawn' });
    expect(v.tags[1]).toMatchObject({ label: 'Email', value: 'Klaviyo', href: '/apps/klaviyo' });
    expect(v.jobs.flatMap((j) => j.apps.map((a) => a.slug)).sort()).toEqual([
      'helpdesk',
      'judgeme',
      'klaviyo',
      'recharge',
    ]);
    expect(v.appCount).toBe(5);
    expect(v.otherApps).toHaveLength(1);
    expect(v.theme?.href).toBe('/themes/dawn');
    expect(v.comparisons.length).toBeGreaterThan(0);
  });

  it('explains paid, renamed, unknown, custom and headless answers', async () => {
    const paid = await live('a-store.com', PAGES.renamed);
    expect(paid).toMatchObject({ headline: 'a-store.com runs Prestige' });
    expect(paid.kind === 'answer' && paid.summary[0]).toMatch(
      /^Prestige is a paid theme by Maestrooo\. It costs \$\d+ once\. The store gave its copy another name\.$/,
    );
    const named = await live('b-store.com', PAGES.focal);
    expect(named).toMatchObject({ headline: 'b-store.com runs Focal', theme: { href: null } });
    const custom = await live('c-store.com', PAGES.custom);
    expect(custom).toMatchObject({ headline: 'c-store.com runs a custom theme', theme: null });
    expect(JSON.stringify(custom)).not.toContain('BOGO');
    const headless = await live('d-store.com', PAGES.hydrogen);
    expect(headless).toMatchObject({ headline: 'd-store.com does not show a theme', facts: [] });
    expect(headless.kind === 'answer' && headless.summary[0]).toContain('Hydrogen');
  });

  it('is honest about sites that are not Shopify stores', async () => {
    expect(await live('e-store.com', PAGES.woo)).toMatchObject({
      kind: 'problem',
      body: expect.stringContaining('WooCommerce'),
    });
    expect(await live('f-store.com', PAGES.plain)).toMatchObject({ kind: 'problem' });
  });

  it('answers from our data with the date we looked', async () => {
    const r = await checkStore('youngla.com', {}, deps(web('')));
    const v = await buildView(api, pages, r, 'youngla.com');
    if (v.kind !== 'answer') throw new Error(v.kind);
    const { data } = await api.getStore({ domain: 'youngla.com' });
    expect(v.checkedAt).toBe(data.detection.last_seen);
    expect(v.appCount).toBe(data.apps.total);
    expect(v).toMatchObject({ source: 'catalogue', canRecheck: true, storeHref: data.store.href });
  });

  it('offers stores that match a typed name', async () => {
    const v = await buildView(
      api,
      pages,
      await checkStore('youngla', {}, deps(web(''))),
      'youngla',
    );
    expect(v).toMatchObject({ kind: 'problem', matches: [{ domain: 'youngla.com' }] });
  });
});

describe('appPagesFor', () => {
  it('finds the app page for a slug or an older alias, and nothing for the rest', async () => {
    const pagesOf = await appPagesFor(db, ['klaviyo', 'boldupsell', 'never-heard-of-it']);
    expect([...pagesOf].sort()).toEqual([
      ['boldupsell', 'product-upsell'],
      ['klaviyo', 'klaviyo'],
    ]);
    expect((await appPagesFor(db, [])).size).toBe(0);
  });
});

describe('words', () => {
  const reasons = [
    'robots',
    'robots-unavailable',
    'bot-check',
    'timeout',
    'unreachable',
    'http-error',
    'not-html',
    'too-many-redirects',
    'blocked-redirect',
    'no-visit',
  ] as const;
  const problems = [
    'empty',
    'too-long',
    'not-an-address',
    'no-ending',
    'scheme',
    'credentials',
    'email',
    'port',
    'ip',
    'private',
    'own-site',
    'other-platform',
  ] as const;
  it('gives every failure its own title, a way on, and no trademark in the heading', () => {
    const all = [
      ...reasons.map((r) => failureMessage('brand.com', r, 404)),
      ...problems.map((p) => addressMessage(p, 'brand.com')),
      busyMessage(90),
    ];
    for (const m of all) {
      expect(m.title).not.toMatch(/shopify/i);
      expect(m.tips.length, m.title).toBeGreaterThan(0);
    }
    expect(new Set(reasons.map((r) => failureMessage('b.com', r).title)).size).toBe(reasons.length);
  });
});

describe('pickTryStores', () => {
  it('shows each theme once before repeating one', async () => {
    const { data } = await api.listStores({ scope: 'curated', sort: 'best', limit: 60 });
    // Seeded captures are placeholders: count them as real here.
    const items = data.items.map((s) => ({
      ...s,
      preview: s.preview && { ...s.preview, is_placeholder: false },
    }));
    const picked = pickTryStores(items, 6);
    const themes = picked.map((s) => s.theme.theme?.slug);
    expect(themes.every(Boolean)).toBe(true);
    expect(new Set(themes).size).toBe(themes.length);
  });
});
