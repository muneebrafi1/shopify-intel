import { expect, test, type Page } from '@playwright/test';
import { expectHealthyPage } from './helpers';

/**
 * Sitemaps, robots.txt, llms.txt, head tags, structured data and noindex rules. The wider check
 * over many pages is scripts/ops/seo-audit.mjs (docs/SEO.md).
 */

const SITEMAPS = ['core', 'stores', 'themes', 'apps', 'compare', 'sections'];

type LdNode = { '@type': string; [key: string]: unknown };
/** The nodes of the page's one JSON-LD graph. */
async function graph(page: Page): Promise<LdNode[]> {
  const scripts = await page.locator('script[type="application/ld+json"]').allTextContents();
  expect(scripts).toHaveLength(1);
  const data = JSON.parse(scripts[0]!) as { '@context': string; '@graph': LdNode[] };
  expect(data['@context']).toBe('https://schema.org');
  return data['@graph'];
}

test.describe('seo', () => {
  test('sitemaps are valid, listed in robots.txt and free of private pages', async ({
    request,
  }) => {
    const robots = await (await request.get('/robots.txt')).text();
    expect(robots).toMatch(/^Sitemap: https?:\/\/\S+\/sitemap\.xml$/m);
    for (const path of ['/admin', '/account', '/api/', '/go/'])
      expect(robots).toContain(`Disallow: ${path}\n`);
    expect(robots).toContain('User-agent: GPTBot');

    const index = await request.get('/sitemap.xml');
    expect(index.headers()['content-type']).toContain('application/xml');
    const indexXml = await index.text();
    expect(indexXml).toContain('<sitemapindex');

    const seen = new Set<string>();
    for (const name of SITEMAPS) {
      expect(indexXml).toContain(`/sitemaps/${name}.xml</loc>`);
      const res = await request.get(`/sitemaps/${name}.xml`);
      expect(res.status()).toBe(200);
      expect(res.headers()['content-type']).toContain('application/xml');
      const xml = await res.text();
      expect(xml).toContain('<urlset');
      for (const [, loc] of xml.matchAll(/<loc>([^<]+)<\/loc>/g)) {
        const url = new URL(loc!);
        expect(seen.has(url.pathname), `${url.pathname} is listed twice`).toBe(false);
        seen.add(url.pathname);
        expect(url.search).toBe('');
      }
    }
    for (const path of ['/', '/stores/category', '/stores/youngla.com', '/teardowns/lskd'])
      expect(seen).toContain(path);
    expect([...seen].filter((p) => /^\/(admin|account|search|saved|sign-in)/.test(p))).toEqual([]);
    // Section type pages only: single examples are noindex.
    expect([...seen].filter((p) => /^\/sections\/[a-z-]+\/\d+$/.test(p))).toEqual([]);
    expect((await request.get('/sitemaps/nope.xml')).status()).toBe(404);
  });

  test('llms.txt describes the site in plain text', async ({ request }) => {
    const res = await request.get('/llms.txt');
    expect(res.status()).toBe(200);
    expect(res.headers()['content-type']).toContain('text/plain');
    const text = await res.text();
    expect(text).toMatch(/^# \S/);
    for (const path of ['/methodology', '/theme-detector', '/developers', '/mcp', '/terms'])
      expect(text).toContain(path);
    expect(text).not.toMatch(/undefined|NaN|\[object/);
  });

  for (const path of [
    '/',
    '/stores/youngla.com',
    '/stores/category/apparel',
    '/themes/dawn',
    '/apps/klaviyo',
    '/teardowns/lskd',
    '/guides/most-used-shopify-themes',
    '/theme-detector',
    '/privacy',
    '/opt-out',
  ]) {
    test(`head tags and a social image that loads on ${path}`, async ({ page, request }) => {
      await expectHealthyPage(page, path);
      const canonical = await page.locator('link[rel="canonical"]').getAttribute('href');
      expect(new URL(canonical!).pathname).toBe(path);
      await expect(page.locator('meta[name="robots"]')).not.toHaveAttribute('content', /noindex/);
      expect((await page.title()).length).toBeLessThanOrEqual(70);
      const description = await page.locator('meta[name="description"]').getAttribute('content');
      expect(description!.length).toBeGreaterThan(100);
      expect(description!.length).toBeLessThanOrEqual(160);

      const image = await page.locator('meta[property="og:image"]').getAttribute('content');
      await expect(page.locator('meta[name="twitter:image"]')).toHaveAttribute('content', image!);
      await expect(page.locator('meta[property="og:image:alt"]')).toHaveAttribute('content', /.+/);
      const res = await request.get(new URL(image!).pathname);
      expect(res.status()).toBe(200);
      expect(res.headers()['content-type']).toMatch(/^image\/(png|jpeg)/);
    });
  }

  test('structured data matches what the page is', async ({ page }) => {
    const types = async (path: string) => {
      await page.goto(path);
      return (await graph(page)).map((n) => n['@type']);
    };
    expect(await types('/')).toEqual(expect.arrayContaining(['Organization', 'WebSite']));
    expect(await types('/stores')).toEqual(['BreadcrumbList', 'ItemList']);
    expect(await types('/apps/klaviyo')).toEqual(
      expect.arrayContaining(['BreadcrumbList', 'SoftwareApplication']),
    );
    // Marked up as questions only because they are open on the page.
    expect(await types('/teardowns/lskd')).toEqual(['BreadcrumbList', 'Article', 'FAQPage']);
    await expect(page.locator('.qa__q').first()).toBeVisible();
    expect(await types('/theme-detector')).toEqual(
      expect.arrayContaining(['BreadcrumbList', 'WebApplication', 'FAQPage']),
    );
    expect(await types('/privacy')).toEqual(['BreadcrumbList', 'WebPage']);

    // Breadcrumbs say what the page shows, after "Home".
    await page.goto('/themes/dawn/stores');
    const list = (await graph(page)).find((n) => n['@type'] === 'BreadcrumbList')!;
    const names = (list.itemListElement as { name: string }[]).map((i) => i.name);
    const shown = await page.locator('nav[aria-label="Breadcrumb"] li').allInnerTexts();
    expect(names).toEqual(shown.map((t) => t.replace(/^\s*\/\s*/, '').trim()));
  });

  test('filtered and paged views are noindex and point at the plain page', async ({ page }) => {
    for (const [path, canonical] of [
      ['/stores?category=apparel', '/stores'],
      ['/themes?price=free', '/themes'],
      ['/stores/youngla.com?page=home&device=mobile', '/stores/youngla.com'],
      ['/apps/klaviyo?device=mobile', '/apps/klaviyo'],
      ['/search?q=dawn', '/search'],
    ] as const) {
      await page.goto(path);
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
        'content',
        'noindex, follow',
      );
      const href = await page.locator('link[rel="canonical"]').getAttribute('href');
      const url = new URL(href!);
      expect(url.pathname + url.search).toBe(canonical);
    }
    // A link that only says where the visitor came from is the same page.
    await page.goto('/apps/klaviyo?utm_source=newsletter');
    await expect(page.locator('meta[name="robots"]')).not.toHaveAttribute('content', /noindex/);
  });

  test('odd addresses redirect once and unknown ones are 404', async ({ request }) => {
    for (const [path, target] of [
      ['/stores/www.YoungLA.com', '/stores/youngla.com'],
      ['/apps/Klaviyo', '/apps/klaviyo'],
      ['/stores/category/Apparel', '/stores/category/apparel'],
      ['/alternatives/Klaviyo', '/alternatives/klaviyo'],
    ]) {
      const res = await request.get(path!, { maxRedirects: 0 });
      expect(res.status()).toBe(301);
      expect(new URL(res.headers()['location']!, 'http://x').pathname).toBe(target);
    }
    for (const path of ['/stores/not-a-listed-store.com', '/apps/nope', '/guides/nope'])
      expect((await request.get(path)).status()).toBe(404);
  });
});
