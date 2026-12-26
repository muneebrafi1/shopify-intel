import { expect, test, type Page } from '@playwright/test';
import { expectHealthyPage, prepare } from './helpers';

/**
 * /theme-finder: what you sell, budget and built-in features as links, and themes ranked by how
 * many hand-picked stores in that industry run them. Runs at 390px and 1440px.
 */
const ROUTES = [
  '/theme-finder',
  '/theme-finder?sells=jewelry',
  '/theme-finder?sells=jewelry&screens=mobile',
  '/theme-finder?sells=pets&budget=350',
  '/theme-finder?budget=free',
  '/theme-finder?needs=sticky-cart,quick-view',
  // No free theme lists a sticky cart button: nothing matches, the page still answers.
  '/theme-finder?sells=beauty&budget=free&needs=sticky-cart',
  '/theme-finder?sells=nope&budget=1&needs=nope',
];

interface Theme {
  slug: string;
  name: string;
  price: { cents: number | null };
  usage: { stores: number };
  evidence: { stores: number; of: number; features: string[]; examples: unknown[] };
}
const themesFor = async (page: Page, query: string) =>
  (
    (await (await page.request.get(`/api/v1/themes?${query}&limit=100&facets=false`)).json()) as {
      data: { items: Theme[] };
    }
  ).data.items;

test.describe('theme finder is healthy', () => {
  for (const path of ROUTES) {
    test(path, async ({ page }) => {
      await expectHealthyPage(page, path);
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
        'href',
        /\/theme-finder$/,
      );
      // Only the plain page is indexed; every answer points back at it.
      await expect(page.locator('meta[name="robots"][content*="noindex"]')).toHaveCount(
        path.includes('?') ? 1 : 0,
      );
      await expect(page.locator('h1')).not.toContainText('Shopify');
      // Counts, never scores.
      await expect(page.locator('main')).not.toContainText(/\d+\s?% match/i);
    });
  }
});

test('before anything is chosen it already says what each industry runs', async ({ page }) => {
  await prepare(page);
  await page.goto('/theme-finder');
  const industries = page.locator('[data-finder="sells"] a');
  const n = await industries.count();
  expect(n).toBeGreaterThan(10);
  const tiles = page.locator('.tile:has(.stretched-link)');
  await expect(tiles).toHaveCount(n);
  const jewelry = tiles.filter({ has: page.getByRole('link', { name: 'Jewelry', exact: true }) });
  await expect(jewelry).toContainText(/\d+ stores?/);
  await expect(jewelry.locator('a')).toHaveAttribute('href', '/theme-finder?sells=jewelry');
});

test('an industry ranks themes by its own stores, with those stores as proof', async ({ page }) => {
  await prepare(page);
  const themes = (await themesFor(page, 'category=jewelry')).filter((t) => t.evidence.stores > 0);
  await page.goto('/theme-finder');
  await page.locator('[data-finder="sells"] a', { hasText: 'Jewelry' }).click();
  await page.waitForURL(/sells=jewelry/, { waitUntil: 'domcontentloaded' });
  const results = page.locator('[data-theme-result]');
  const strong = themes.filter((t) => t.evidence.stores >= 3);
  const first = strong[0] ?? themes[0]!;
  await expect(results.first()).toContainText(first.name);
  await expect(results.first().locator('.fr__why')).toContainText(
    `${first.evidence.stores} of ${first.evidence.of} jewelry stores`,
  );
  // Most used first, and every theme a jewelry store runs is there.
  const slugs = await results.evaluateAll((els) =>
    els.map((e) => e.getAttribute('data-theme-result')),
  );
  expect(slugs).toHaveLength(themes.length);
  const uses = slugs.map((s) => themes.find((t) => t.slug === s)!.evidence.stores);
  expect(uses).toEqual([...uses].sort((a, b) => b - a));
  await expect(results.first().locator('a.exshot').first()).toHaveAttribute(
    'href',
    /^\/stores\/[a-z0-9.-]+$/,
  );
});

test('budget and features narrow the answer and can be taken away again', async ({ page }) => {
  await prepare(page);
  await page.goto('/theme-finder?sells=pets');
  await page.locator('[data-finder="budget"] a', { hasText: 'Up to $350' }).click();
  await page.waitForURL(/sells=pets&budget=350/, { waitUntil: 'domcontentloaded' });
  const themes = await themesFor(page, 'category=pets');
  const cheap = new Set(
    themes.filter((t) => t.price.cents !== null && t.price.cents <= 35000).map((t) => t.slug),
  );
  const shown = await page
    .locator('.tf__answer > .tf__list [data-theme-result]')
    .evaluateAll((els) => els.map((e) => e.getAttribute('data-theme-result')!));
  expect(shown.length).toBeGreaterThan(0);
  for (const slug of shown) expect(cheap.has(slug)).toBe(true);

  await page.goto('/theme-finder?needs=back-in-stock');
  const listed = await themesFor(page, 'evidence=true');
  const has = listed.filter((t) => t.evidence.features.includes('Back-in-stock alert'));
  await expect(page.locator('[data-theme-result]')).toHaveCount(Math.min(8, has.length));
  const chip = page.locator('[data-finder="needs"] a[aria-current="true"]');
  await expect(chip).toHaveText(/Back in stock alert/);
  await expect(chip).toHaveAttribute('href', '/theme-finder');
});

test('says so when nothing fits and shows what the industry uses instead', async ({ page }) => {
  await prepare(page);
  await page.goto('/theme-finder?sells=beauty&budget=free&needs=sticky-cart');
  const heading = page.locator('#tf-answer');
  await expect(heading).toContainText(/^(We cover no|No beauty store|Few beauty stores)/);
  await expect(
    page.getByRole('heading', { name: 'What beauty stores use most at any price' }),
  ).toBeVisible();
  expect(await page.locator('[data-theme-result]').count()).toBeGreaterThan(0);
  await expect(page.getByRole('link', { name: 'Remove the limits' })).toHaveAttribute(
    'href',
    '/theme-finder?sells=beauty#answer',
  );
});

test('no theme at all: one tap takes away what stands in the way', async ({ page }) => {
  await prepare(page);
  await page.goto('/theme-finder?budget=free&needs=sticky-cart');
  await expect(page.locator('#tf-answer')).toContainText('We cover no free theme');
  await expect(page.locator('[data-theme-result]')).toHaveCount(0);
  const ways = page.locator('.tf__ways a');
  await expect(ways).toHaveCount(2);
  await ways.filter({ hasText: 'at any price' }).click();
  await page.waitForURL(/\/theme-finder\?needs=sticky-cart$/);
  expect(await page.locator('[data-theme-result]').count()).toBeGreaterThan(0);
});

test('works without JavaScript, phone pages included', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await prepare(page);
  await page.goto('/theme-finder?sells=jewelry&budget=free');
  await page.getByRole('group', { name: 'Pages shown' }).getByText('Phone').click();
  await page.waitForURL(/budget=free&screens=mobile/, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('.fr__shots--mobile').first()).toBeVisible();
  await expect(page.locator('.fr__shots .shot--desktop')).toHaveCount(0);
  await context.close();
});
