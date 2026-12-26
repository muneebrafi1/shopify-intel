import { describe, expect, it } from 'vitest';
import {
  BATCH,
  blocker,
  changedSince,
  compare,
  messages,
  readSitemaps,
} from '../../scripts/ops/indexnow.ts';
import { isIndexNowKey } from '../../src/lib/indexnow.ts';

const BASE = 'https://site.test';
const KEY = 'test-key-0001';
const site = (files: Record<string, string>) => async (url: string) => {
  const body = files[url.replace(BASE, '')];
  if (body === undefined) throw new Error(`${url} answered 404`);
  return body;
};

describe('IndexNow', () => {
  it('knows a usable key', () => {
    expect(isIndexNowKey(KEY)).toBe(true);
    for (const key of [undefined, '', 'short', 'has space 123', 'a/../b-12345'])
      expect(isIndexNowKey(key)).toBe(false);
  });

  it('reads the pages of its own site from all sitemaps', async () => {
    const pages = await readSitemaps(
      BASE,
      site({
        '/sitemap.xml': `<sitemapindex><sitemap><loc>${BASE}/sitemaps/a.xml</loc></sitemap><sitemap><loc>https://other.test/x.xml</loc></sitemap></sitemapindex>`,
        '/sitemaps/a.xml': `<urlset><url><loc>${BASE}/</loc><lastmod>2026-12-01</lastmod><image:image><image:loc>${BASE}/i.webp</image:loc></image:image></url>\n<url><loc>${BASE}/a?b=1&amp;c=2</loc></url><url><loc>https://other.test/</loc></url></urlset>`,
      }),
    );
    expect(pages).toEqual({ [`${BASE}/`]: '2026-12-01', [`${BASE}/a?b=1&c=2`]: '' });
  });

  it('finds what is new, changed and gone', () => {
    expect(
      compare(
        { a: '2026-12-02', b: '2026-12-01', c: '' },
        { a: '2026-12-01', b: '2026-12-01', d: '' },
      ),
    ).toEqual({ added: ['c'], changed: ['a'], removed: ['d'] });
    expect(changedSince({ a: '2026-12-02', b: '2026-12-01', c: '' }, '2026-12-02')).toEqual(['a']);
  });

  it('writes messages the protocol accepts', () => {
    const urls = Array.from({ length: BATCH + 1 }, (_, i) => `${BASE}/${i}`);
    const [first, second] = messages(BASE, KEY, urls);
    expect(first).toMatchObject({
      host: 'site.test',
      key: KEY,
      keyLocation: `${BASE}/${KEY}.txt`,
    });
    expect([first!.urlList.length, second!.urlList.length]).toEqual([BATCH, 1]);
    expect(messages(BASE, KEY, [])).toEqual([]);
  });

  it('refuses a preview and a site that does not serve the key', async () => {
    const open = { '/robots.txt': 'User-agent: *\nDisallow: /admin\n', [`/${KEY}.txt`]: KEY };
    expect(await blocker(BASE, KEY, site(open))).toBeNull();
    expect(
      await blocker(BASE, KEY, site({ ...open, '/robots.txt': 'User-agent: *\nDisallow: /\n' })),
    ).toContain('preview');
    expect(await blocker(BASE, KEY, site({ '/robots.txt': '' }))).toContain('INDEXNOW_KEY');
    expect(await blocker('http://site.test', KEY, site(open))).toContain('https');
  });
});
