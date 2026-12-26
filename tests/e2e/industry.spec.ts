import { expect, test, type Page } from '@playwright/test';
import { expectHealthyPage, prepare } from './helpers';

/**
 * "Best themes for <industry>", "best apps for <industry>" and "stores that use <app>": the pages
 * people search for. Healthy at 390px and 1440px, one address each, numbers from the API.
 */
const PAGES = [
  '/themes/for',
  '/themes/for/jewelry',
  '/themes/for/pets',
  '/apps/for',
  '/apps/for/beauty',
  '/apps/for/electronics',
  '/apps/klaviyo/stores',
];

type LdNode = { '@type': string; mainEntity?: { name: string }[] };
const graph = async (page: Page) =>
  (
    JSON.parse((await page.locator('script[type="application/ld+json"]').textContent())!) as {
      '@graph': LdNode[];
    }
  )['@graph'];

test.describe('industry pages', () => {
  for (const path of PAGES)
    test(`${path} is healthy and indexed`, async ({ page }) => {
      await expectHealthyPage(page, path);
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
        'href',
        new RegExp(`${path}$`),
      );
      await expect(page.locator('meta[name="robots"][content*="noindex"]')).toHaveCount(0);
      await expect(page.locator('h1')).not.toContainText('Shopify');
      expect(await page.title()).toContain('Shopify');
    });

  test('the questions on the page are the ones in the structured data', async ({ page }) => {
    for (const path of ['/themes/for/jewelry', '/apps/for/beauty', '/apps/klaviyo/stores']) {
      await page.goto(path);
      const faq = (await graph(page)).find((n) => n['@type'] === 'FAQPage')!;
      const shown = await page.locator('.qa__q').allInnerTexts();
      expect(shown.length).toBeGreaterThanOrEqual(3);
      expect(faq.mainEntity!.map((q) => q.name)).toEqual(shown.map((t) => t.trim()));
    }
  });

  test('themes and apps of an industry lead to each other and to its stores', async ({ page }) => {
    await prepare(page);
    await page.goto('/themes/for');
    await page.getByRole('link', { name: 'Jewelry', exact: true }).click();
    await expect(page).toHaveURL(/\/themes\/for\/jewelry$/);
    const main = page.locator('main');
    await expect(main.locator('a[href="/theme-finder?sells=jewelry"]').first()).toBeVisible();
    await expect(main.locator('a[href="/stores/category/jewelry"]').first()).toBeVisible();
    await main.locator('a[href="/apps/for/jewelry"]').click();
    await expect(page.locator('h1')).toHaveText('Best apps for jewelry stores');
    await expect(page.locator('main a[href="/stack-planner?for=jewelry"]').first()).toBeVisible();
  });

  test('a thin industry says so and is not indexed', async ({ page }) => {
    const res = await page.request.get('/api/v1/insights');
    const { data } = (await res.json()) as { data: { industries: { slug: string }[] } };
    for (const { slug } of data.industries) {
      const one = await page.request.get(`/api/v1/insights?category=${slug}`);
      const known = ((await one.json()) as { data: { themes: { identified: number } } }).data.themes
        .identified;
      const html = await (await page.request.get(`/themes/for/${slug}`)).text();
      expect(/name="robots" content="noindex/.test(html), slug).toBe(known < 15);
      expect(html.includes('read this as examples'), slug).toBe(known < 15);
    }
  });

  test('stores that use an app: the filter counts, pages and stays out of the index', async ({
    page,
  }) => {
    await prepare(page);
    await page.goto('/apps/klaviyo/stores');
    const cards = page.locator('.store-card');
    await expect(cards).toHaveCount(24);
    const pets = page.locator('.sells a[href$="?sells=pets"]');
    const n = Number((await pets.locator('.sells__n').textContent())!.trim().split(' ')[0]);
    await pets.click();
    await expect(page.locator('h1')).toContainText('Pet stores that use');
    await expect(page.locator('.sells a[aria-current]')).toContainText('Pets');
    await expect(cards).toHaveCount(Math.min(24, n));
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);

    await page.goto('/apps/klaviyo/stores');
    const first = await cards.first().locator('h3').textContent();
    await page.getByRole('link', { name: 'Next page' }).click();
    await expect(page.locator('.as__paging')).toContainText('Stores 25 to 48');
    expect(await cards.first().locator('h3').textContent()).not.toBe(first);
  });

  test('unknown and odd addresses', async ({ request }) => {
    for (const path of ['/themes/for/nope', '/apps/for/nope', '/apps/nope/stores'])
      expect((await request.get(path)).status()).toBe(404);
    for (const [path, target] of [
      ['/themes/for/Jewelry', '/themes/for/jewelry'],
      ['/apps/Klaviyo/stores', '/apps/klaviyo/stores'],
      ['/apps/klaviyo/stores?sells=nope', '/apps/klaviyo/stores'],
    ]) {
      const res = await request.get(path!, { maxRedirects: 0 });
      expect([301, 302]).toContain(res.status());
      expect(res.headers()['location']).toMatch(new RegExp(`${target}$`));
    }
  });
});
