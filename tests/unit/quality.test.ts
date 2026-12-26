/** data/curation/quality.json: what it takes down is gone everywhere, and no pick still points at it. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import storeNames from '../../data/curation/store-names.json' with { type: 'json' };
import { DEVICES, PAGE_TYPES } from '../../src/lib/taxonomy.ts';
import { SITEMAP_NAMES, buildSitemap } from '../../src/server/repo/sitemap.ts';
import { DETECTIONS, PICKED, QUALITY, isListed } from './helpers/counts.ts';
import { ROOT, get, setup } from './helpers/db.ts';

const { db, api, http } = setup();
afterAll(() => db.close());

const hidden = Object.keys(QUALITY.hidden);
const listed = DETECTIONS.map((d) => d.domain).sort();

describe('quality.json', () => {
  it('names curated stores only, each once', () => {
    const named = [...hidden, ...QUALITY.best];
    expect(named.filter((d) => !PICKED.has(d))).toEqual([]);
    expect(named.filter((d, i) => named.indexOf(d) !== i)).toEqual([]);
  });

  // A store without one good picture left is hidden until new ones exist, so it can be in both.
  it('takes down captures by their file', () => {
    const slugs = (list: readonly { slug: string }[]) => list.map((x) => x.slug).join('|');
    const file = new RegExp(
      `^shots/([^/]+)/(?:${slugs(PAGE_TYPES)})/(?:${slugs(DEVICES)})/\\d{8}T\\d{6}Z\\.webp$`,
    );
    const wrong = Object.keys(QUALITY.captures).filter((key) => {
      return !PICKED.has(file.exec(key)?.[1] ?? '');
    });
    expect(wrong).toEqual([]);
  });
});

describe('hidden stores', () => {
  it('answer 404', async () => {
    for (const domain of hidden)
      expect((await get(http, `/api/v1/stores/${domain}`)).status, domain).toBe(404);
  });

  it('are the only curated stores missing from the store list', async () => {
    const found: string[] = [];
    let cursor: string | undefined;
    do {
      const page = await api.listStores({
        scope: 'all',
        sort: 'domain',
        limit: 60,
        facets: false,
        ...(cursor ? { cursor } : {}),
      });
      found.push(...page.data.items.map((s) => s.domain));
      cursor = page.meta.pagination?.next_cursor ?? undefined;
    } while (cursor);
    expect(found.sort()).toEqual(listed);
  });

  it('are not found by search', async () => {
    for (const domain of hidden) {
      const { data } = await api.search({ q: domain });
      const refs = data.groups.flatMap((g) => g.items.map((i) => i.ref));
      expect(refs, domain).not.toContain(domain);
    }
    const indexed = await db.all<{ ref: string }>(
      "SELECT ref FROM search_index WHERE kind = 'store'",
    );
    expect(indexed.map((r) => r.ref).sort()).toEqual(listed);
  });

  it('are in no sitemap, neither as a page nor as a picture', async () => {
    const origin = 'https://example.test';
    const urls = (
      await Promise.all(SITEMAP_NAMES.map((name) => buildSitemap(db, name, origin)))
    ).flatMap((xml) => [...xml.matchAll(/<(?:image:)?loc>([^<]+)</g)].map((m) => m[1]!));
    expect(urls.filter((url) => url.split('/').some((part) => part in QUALITY.hidden))).toEqual([]);
    const pages = urls.flatMap((url) => /\/stores\/([^/]+\.[^/]+)$/.exec(url)?.[1] ?? []);
    expect(pages.sort()).toEqual(listed);
  });
});

describe('store-names.json', () => {
  it('names the stores it corrects', async () => {
    const names = Object.entries(storeNames.names).filter(([domain]) => isListed(domain));
    for (const [domain, name] of names)
      expect((await api.getStore({ domain })).data.store.display_name, domain).toBe(name);
  });
});

describe('pictures picked by hand', () => {
  /** These name stores and crops to keep out, so a hidden store in them does no harm. */
  const KEEP_OUT = new Set(['avoid', 'saleLedHomes', 'hideSectionIds']);

  /** The capture behind a picture: its small copies and the crops cut from it go down with it. */
  const captureOf = (key: string) =>
    key.replace(/^crops\/(.+)\/[^/]+$/, 'shots/$1.webp').replace(/\.(?:tile|top)\.webp$/, '.webp');

  const offending = (value: unknown, path = ''): string[] => {
    if (typeof value === 'string') {
      const domain = /^(?:shots|crops)\/([^/]+)\//.exec(value)?.[1] ?? value;
      const down = domain in QUALITY.hidden || captureOf(value) in QUALITY.captures;
      return down ? [`${path}: ${value}`] : [];
    }
    if (!value || typeof value !== 'object') return [];
    return Object.entries(value).flatMap(([key, v]) =>
      KEEP_OUT.has(key) ? [] : offending(v, path ? `${path}.${key}` : key),
    );
  };

  it.each(['home-gallery', 'home-picks', 'section-leads', 'theme-leads', 'related-rails'])(
    '%s.json shows nothing that was taken down',
    (file) => {
      const picks = JSON.parse(readFileSync(join(ROOT, `data/curation/${file}.json`), 'utf8'));
      expect(offending(picks)).toEqual([]);
    },
  );
});
