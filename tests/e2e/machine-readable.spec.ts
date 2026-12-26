import { expect, test } from '@playwright/test';
import { expectHealthyPage } from './helpers';

/** What assistants, feed readers and spreadsheets read: page texts, llms files, /data and the feed. */

const PAGES = [
  '/stores/youngla.com',
  '/themes/dawn',
  '/apps/klaviyo',
  '/compare/judgeme-vs-yotpo',
  '/alternatives/klaviyo',
  '/teardowns/youngla',
  '/stores/category/jewelry',
  '/apps/categories/reviews',
  '/guides/most-used-shopify-themes',
];

test.describe('machine-readable pages', () => {
  test('every kind of page has a text version that points back at it', async ({ request }) => {
    for (const path of PAGES) {
      const page = await (await request.get(path)).text();
      const alternate = /<link rel="alternate" type="text\/markdown" href="([^"]+)"/.exec(
        page,
      )?.[1];
      expect(alternate && new URL(alternate).pathname, path).toBe(`${path}.md`);

      const res = await request.get(`${path}.md`);
      expect(res.status(), path).toBe(200);
      const headers = res.headers();
      expect(headers['content-type']).toBe('text/markdown; charset=utf-8');
      expect(headers['x-robots-tag']).toContain('noindex');
      expect(headers['link']).toMatch(new RegExp(`^<https?://[^>]+${path}>; rel="canonical"$`));
      const text = await res.text();
      expect(text).toMatch(/^# \S/);
      expect(text).toContain(`${path}\n`);
      expect(text).not.toMatch(/undefined|NaN|\[object|<\/?[a-z]+>/);
    }
  });

  test('addresses are lowercase, and unknown ones are not found', async ({ request }) => {
    const upper = await request.get('/stores/YoungLA.com.md', { maxRedirects: 0 });
    expect([upper.status(), upper.headers()['location']]).toEqual([301, '/stores/youngla.com.md']);
    for (const path of [
      '/stores/not-a-listed-store.com.md',
      '/themes/nope.md',
      '/guides/nope.md',
      '/data/nope.csv',
      '/not-the-key.txt',
    ])
      expect((await request.get(path)).status(), path).toBe(404);
  });

  test('llms-full.txt and the feed are complete', async ({ request }) => {
    const full = await request.get('/llms-full.txt');
    expect(full.headers()['content-type']).toContain('text/plain');
    const text = await full.text();
    expect(text).toContain('## Theme use');
    expect(text).toContain('/themes/dawn.md');
    expect(text.length).toBeLessThan(200_000);

    const feed = await request.get('/feed.xml');
    expect(feed.headers()['content-type']).toContain('application/atom+xml');
    expect(await feed.text()).toContain('/guides/most-used-shopify-themes</id>');
    expect(await (await request.get('/guides')).text()).toContain('type="application/atom+xml"');
  });

  test('/data offers every table as CSV and JSON', async ({ page, request }) => {
    await expectHealthyPage(page, '/data');
    const files = await page
      .locator('.files a[href^="/data/"]')
      .evaluateAll((links) => links.map((a) => a.getAttribute('href')!));
    expect(files.length).toBeGreaterThanOrEqual(10);
    for (const file of files) {
      const res = await request.get(file);
      expect(res.status(), file).toBe(200);
      if (file.endsWith('.csv')) {
        expect(res.headers()['content-disposition']).toContain('attachment');
        expect((await res.text()).split('\r\n').length).toBeGreaterThan(5);
      } else expect(((await res.json()) as { rows: unknown[] }).rows.length).toBeGreaterThan(4);
    }
    const ld = await page.locator('script[type="application/ld+json"]').textContent();
    const graph = (JSON.parse(ld!) as { '@graph': Record<string, unknown>[] })['@graph'];
    const dataset = graph.find((n) => n['@type'] === 'Dataset')!;
    expect(dataset['distribution']).toHaveLength(files.length);
    expect(String(dataset['license'])).toContain('/terms');
  });
});
