import { expect, test, type Page } from '@playwright/test';
import { MIN_GALLERY_STORES } from '../../src/lib/seo';
import { expectHealthyPage, prepare } from './helpers';

/**
 * Themes index (/themes), theme detail (/themes/<slug>) and its store gallery
 * (/themes/<slug>/stores). Runs at 390px and 1440px (see playwright.config.ts). Numbers are read
 * from the API, so the tests hold for any seed.
 */

const ROUTES = [
  '/themes',
  '/themes?view=index',
  '/themes?price=free',
  '/themes?price=400-plus&sort=name',
  '/themes?vendor=maestrooo&view=index',
  '/themes?price=paid&vendor=shopify',
  '/themes?q=maestro',
  '/themes?q=zzzz',
  '/themes/prestige',
  '/themes/dawn',
  '/themes/hyper',
  '/themes/barcelona',
  '/themes/bespoke',
  '/themes/prestige?page=collection&device=mobile',
  '/themes/dawn?page=product&device=mobile',
  '/themes/prestige/stores',
  '/themes/prestige/stores?sells=jewelry',
];

interface ApiTheme {
  slug: string;
  name: string;
  usage: { stores: number; denominator: number; rank: number | null };
  curated_store_count: number;
  industries: { slug: string; name: string; stores: number; of: number }[];
}
const api = async <T>(page: Page, path: string): Promise<T> =>
  ((await (await page.request.get(`/api/v1${path}`)).json()) as { data: T }).data;
const allThemes = async (page: Page) =>
  (await api<{ items: ApiTheme[] }>(page, '/themes?limit=100')).items;

test.describe('themes pages are healthy', () => {
  for (const path of ROUTES) {
    test(path, async ({ page }) => {
      await expectHealthyPage(page, path);
      // Trademark rule: a page's own H1 never contains "Shopify".
      await expect(page.locator('h1')).not.toContainText('Shopify');
    });
  }

  test('unknown theme slugs are 404s', async ({ page }) => {
    await expectHealthyPage(page, '/themes/not-a-real-theme', { status: 404 });
    await expectHealthyPage(page, '/themes/not-a-real-theme/stores', { status: 404 });
  });
});

test.describe('themes index', () => {
  test('says how many stores pay for a theme and leads into the finder', async ({ page }) => {
    await prepare(page);
    const insights = await api<{
      sample: { stores: number };
      themes: { identified: number; free: number; paid: number };
      industries: { slug: string }[];
    }>(page, '/insights');
    await page.goto('/themes');
    const lead = page.locator('.ph__desc');
    await expect(lead).toContainText(insights.sample.stores.toLocaleString('en-US'));
    await expect(lead).toContainText(
      `${insights.themes.free} a free one and ${insights.themes.paid} a paid one`,
    );
    await expect(page.locator('.ph').getByRole('link', { name: /Find one/ })).toHaveAttribute(
      'href',
      '/theme-finder',
    );
    const ask = page.locator('.ti-ask a');
    await expect(ask).toHaveCount(insights.industries.length);
    await expect(ask.first()).toHaveAttribute('href', /^\/theme-finder\?sells=[a-z-]+$/);
    // The makers come last, after the comparison of free and paid themes.
    const headings = await page.locator('main h2').allTextContents();
    expect(headings.map((h) => h.trim())).toEqual([
      expect.stringMatching(/^\d+ themes$/),
      'Is a paid theme worth it?',
      'Browse by maker',
      'Guides to choosing a theme',
    ]);
  });

  test('filters change the results', async ({ page }) => {
    await prepare(page);
    await page.goto('/themes');
    const cards = page.locator('.theme-card');
    const all = await cards.count();
    expect(all).toBeGreaterThan(2);
    await expect(page.locator('.fbar__total')).toContainText(String(all));

    await page.goto('/themes?price=free');
    await expect(cards).toHaveCount(2);
    await expect(page.locator('h1')).toHaveText('Free themes');
    await expect(page.locator('.theme-card__name')).toHaveText(['Dawn', 'Horizon']);
    await expect(page.locator('.fbar__total')).toContainText('2');
    // Price is the pill row: the selected pill is marked, "Any price" clears it.
    const pills = page.locator('.fbar__pills');
    await expect(pills.locator('a[aria-current="true"]')).toHaveText(/Free/);
    await expect(pills.locator('a', { hasText: 'Any price' })).toHaveAttribute('href', '/themes');

    await page.goto('/themes?vendor=maestrooo');
    const names = (await page.locator('.theme-card__name').allTextContents()).map((n) => n.trim());
    expect(names.sort()).toEqual(['Impact', 'Prestige', 'Stretch']);
    // Other filters show as removable chips that clear them.
    const chip = page.locator('.fbar__active a', { hasText: 'Maestrooo' });
    await expect(chip).toHaveAttribute('href', '/themes');
  });

  test('search narrows the themes and keeps the other filters', async ({ page }) => {
    await prepare(page);
    await page.goto('/themes?price=paid');
    const field = page.locator('.fbar__search input[name="q"]');
    await field.fill('maestro');
    await field.press('Enter');
    await page.waitForURL(/q=maestro/);
    expect(new URL(page.url()).searchParams.get('price')).toBe('paid');
    await expect(page.locator('.theme-card__name')).toHaveCount(3);
    await expect(field).toHaveValue('maestro');
  });

  test('an empty filter combination says what to do next', async ({ page }) => {
    await prepare(page);
    await page.goto('/themes?price=paid&vendor=shopify');
    await expect(page.locator('.theme-card')).toHaveCount(0);
    await expect(page.getByText('No themes match these filters')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Clear filters' })).toHaveAttribute(
      'href',
      '/themes',
    );
  });

  test('cards show the price, the stores and who picks the theme', async ({ page }) => {
    await prepare(page);
    const prestige = (await allThemes(page)).find((t) => t.slug === 'prestige')!;
    await page.goto('/themes');
    const card = page.locator('.theme-card', {
      has: page.locator('.theme-card__name', { hasText: 'Prestige' }),
    });
    await expect(card.locator('.tag')).toHaveText('$400');
    await expect(card).toContainText(`on ${prestige.usage.stores} stores`);
    await expect(card.locator('.theme-card__note')).toHaveText(/\S/);
  });

  test('?view=index renders the ranked table; equal usage shares a rank', async ({ page }) => {
    await prepare(page);
    const themes = await allThemes(page);
    await page.goto('/themes?view=index');
    await expect(page.locator('.theme-card')).toHaveCount(0);
    const rows = page.locator('.ttable tbody tr');
    await expect(rows).toHaveCount(themes.length);
    const ranks = (await page.locator('.ttable tbody .ttable__rank').allTextContents()).map((r) =>
      r.trim(),
    );
    expect(ranks).toEqual(themes.map((t) => `#${t.usage.rank}`));
    await expect(rows.first().locator('a')).toHaveAttribute('href', `/themes/${themes[0]!.slug}`);
  });

  test('maker index links to the vendor filter', async ({ page }) => {
    await prepare(page);
    await page.goto('/themes');
    const link = page.locator('.vstrip a', { hasText: 'Maestrooo' });
    await expect(link).toHaveAttribute('href', '/themes?vendor=maestrooo');
  });
});

test.describe('theme detail', () => {
  test('the first screen answers: price, use, facts and the official link', async ({ page }) => {
    await prepare(page);
    const { theme } = await api<{ theme: ApiTheme }>(page, '/themes/prestige');
    await page.goto('/themes/prestige');
    await expect(page.locator('h1')).toHaveText('Prestige');
    await expect(page).toHaveTitle(/^Prestige theme: real stores, price and apps/);
    const hero = page.locator('.hero');
    await expect(hero.locator('.tag')).toHaveText('$400');
    await expect(hero.locator('a', { hasText: 'Maestrooo' })).toHaveAttribute(
      'href',
      '/themes?vendor=maestrooo',
    );
    await expect(hero.locator('.hero__answer')).toContainText(
      `${theme.usage.stores} of the ${theme.usage.denominator.toLocaleString('en-US')} stores`,
    );
    for (const label of ['Price', 'Theme Store reviews', 'Newest version', 'Styles included']) {
      await expect(hero.locator('dt', { hasText: label })).toBeVisible();
    }
    await expect(hero.locator('.hero__facts')).toContainText('Couture');
    // A real store on the theme is visible without scrolling, at both widths.
    await expect(hero.locator('.hero__desktop')).toBeInViewport();

    const cta = page.locator('.th-actions .cta a.btn');
    await expect(cta).toHaveAttribute('href', 'https://themes.shopify.com/themes/prestige');
    await expect(cta).not.toHaveAttribute('rel', /sponsored/);
    await expect(
      page.locator('.th-actions').getByRole('link', { name: 'Compare' }),
    ).toHaveAttribute('href', '#compare');
    await expect(
      page.locator('.th-actions').getByRole('button', { name: 'Save Prestige' }),
    ).toBeVisible();

    const ld = (await page.locator('script[type="application/ld+json"]').allTextContents()).join(
      '\n',
    );
    expect(ld).toContain('BreadcrumbList');
    expect(ld).toContain('SoftwareApplication');
    // Theme Store reviews are not ours to mark up.
    expect(ld).not.toMatch(/aggregateRating|reviewCount/);
  });

  test('built-in features are set against the most used free theme', async ({ page }) => {
    await prepare(page);
    const { feature_gap: gap } = await api<{
      feature_gap: { theme: { name: string }; only_here: string[] };
    }>(page, '/themes/prestige');
    await page.goto('/themes/prestige');
    const built = page.locator('#built-in');
    await expect(built.locator('.built__list li')).toHaveText(gap.only_here);
    await expect(built).toContainText(gap.theme.name);
    await expect(built.locator('.built__source')).toContainText('Shopify Theme Store');
    await built.locator('summary').click();
    await expect(built.getByRole('heading', { name: 'Cart and checkout' })).toBeVisible();
  });

  test('sticky tabs lead to the parts of the page', async ({ page }) => {
    await prepare(page);
    await page.goto('/themes/prestige');
    const tabs = page.locator('.th-tabs .tabs__item');
    for (const href of await tabs.evaluateAll((els) => els.map((e) => e.getAttribute('href')))) {
      await expect(page.locator(href!)).toHaveCount(1);
    }
    await tabs.filter({ hasText: 'Compare' }).click();
    await expect(page.locator('#compare h2')).toBeInViewport();
    await expect(page.locator('.th-tabs')).toBeInViewport();
    await expect(tabs.filter({ hasText: 'Compare' })).toHaveAttribute('aria-current', 'page');
    // Side by side on wide screens: the tab that was chosen is the one marked.
    for (const name of ['Who picks it', 'Apps they add']) {
      await tabs.filter({ hasText: name }).click();
      await expect(tabs.filter({ hasText: name })).toHaveAttribute('aria-current', 'page');
    }
  });

  test('Hyper links to the Theme Store without an affiliate link', async ({ page }) => {
    await prepare(page);
    await page.goto('/themes/hyper');
    const cta = page.locator('.th-actions .cta a.btn');
    await expect(cta).toHaveAttribute('href', 'https://themes.shopify.com/themes/hyper');
    await expect(cta).not.toHaveAttribute('rel', /sponsored/);
    await expect(page.locator('.th-actions .cta')).not.toContainText('Affiliate link');
    // The dropped affiliate link is gone (owner decision): its redirect id is unused.
    const go = await page.request.get('/go/4', { maxRedirects: 0 });
    expect(go.status()).toBe(404);
  });

  test('affiliate CTAs are labelled and sponsored (shared AffiliateCta path)', async ({ page }) => {
    // No theme has an affiliate link right now; the design-system page renders the same
    // AffiliateCta the theme page uses with isAffiliate, so the labelling path stays covered.
    await prepare(page);
    await page.goto('/design-system', { waitUntil: 'domcontentloaded' });
    const cta = page.locator('.cta', { hasText: 'Affiliate link' }).first();
    await expect(cta.locator('a.btn')).toHaveAttribute('rel', /sponsored/);
    await expect(cta).toContainText('Affiliate link');
    await expect(cta.getByRole('link', { name: 'Disclosure' })).toHaveAttribute(
      'href',
      '/affiliate-disclosure',
    );
  });

  test('page-type tabs and the device switch change the captures', async ({ page }) => {
    await prepare(page);
    await page.goto('/themes/dawn', { waitUntil: 'domcontentloaded' });
    const seen = page.locator('#seen-on');
    const panel = seen.locator('[data-seen-panel]');
    await expect(panel).toHaveCount(1);
    await expect(panel).toHaveAttribute('data-page', 'home');
    await expect(panel).toHaveAttribute('data-device', 'desktop');
    // One capture per store, each a link to that store.
    const shots = panel.locator('a.exshot');
    expect(await shots.count()).toBeGreaterThan(2);
    await expect(shots.first()).toHaveAttribute('href', /^\/stores\/[a-z0-9.-]+$/);

    await seen.locator('.seen__tabs a', { hasText: 'Collection' }).click();
    await page.waitForURL(/page=collection/, { waitUntil: 'domcontentloaded' });
    await expect(panel).toHaveAttribute('data-page', 'collection');
    await expect(seen.locator('.seen__tabs a[aria-current="page"]')).toHaveText('Collection');

    const mobile = seen.locator('.seen__device a', { hasText: 'Phone' });
    await expect(mobile).toHaveAttribute('href', /page=collection&device=mobile#seen-on$/);
    await mobile.click();
    await page.waitForURL(/device=mobile/, { waitUntil: 'domcontentloaded' });
    await expect(panel).toHaveAttribute('data-device', 'mobile');
    await expect(panel).toHaveAttribute('data-page', 'collection');
    const img = shots.first().locator('img');
    await expect(img).toBeVisible();
    await expect(img).toHaveAttribute('alt', /collection page.*mobile/);
    // The capture opens the store on the same page type and device.
    await expect(shots.first()).toHaveAttribute(
      'href',
      /\/stores\/[^?]+\?page=collection&device=mobile/,
    );
  });

  test('capture state works from the URL without JavaScript', async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await prepare(page);
    await page.goto('/themes/prestige?page=product&device=mobile');
    const panel = page.locator('#seen-on [data-seen-panel]');
    await expect(panel).toHaveCount(1);
    await expect(panel).toHaveAttribute('data-page', 'product');
    await expect(panel).toHaveAttribute('data-device', 'mobile');
    await expect(page.locator('.seen__tabs a[aria-current="page"]')).toHaveText('Product');
    await expect(page.locator('.seen__device a[aria-current="true"]')).toHaveText('Phone');
    await context.close();
  });

  test('every detected store using the theme can be paged through', async ({ page }) => {
    const { theme } = await api<{ theme: ApiTheme }>(page, '/themes/prestige');
    const seen = new Set<string>();
    let path: string | undefined = '/themes/prestige';
    for (let guard = 0; path && guard < 10; guard++) {
      const html = await (await page.request.get(path)).text();
      const list = html.slice(html.indexOf('id="stores"'));
      const rows = list.slice(list.indexOf('<tbody'), list.indexOf('</tbody>'));
      for (const m of rows.matchAll(/href="(\/stores\/[a-z0-9.-]+)"/g)) seen.add(m[1]!);
      path = /href="([^"]+)"[^>]*rel="next"/.exec(list)?.[1]?.replaceAll('&#38;', '&');
      path = path?.replaceAll('&amp;', '&').split('#')[0];
    }
    expect(seen.size).toBe(theme.usage.stores);
  });

  test('apps are listed by job with the share of the theme’s stores', async ({ page }) => {
    await prepare(page);
    const { app_jobs: jobs } = await api<{
      app_jobs: { category: { slug: string }; share: number; apps: { app: { slug: string } }[] }[];
    }>(page, '/themes/prestige');
    await page.goto('/themes/prestige');
    const reviews = jobs.find((j) => j.category.slug === 'reviews')!;
    const row = page.locator('#apps tbody tr', {
      has: page.locator('a[href="/apps/categories/reviews"]'),
    });
    await expect(row.locator(`a[href="/apps/${reviews.apps[0]!.app.slug}"]`)).toBeVisible();
    await expect(row.locator('.jobs__share')).toContainText(/\d/);
  });

  test('a theme with few stores says so instead of naming a pattern', async ({ page }) => {
    await prepare(page);
    const small = (await allThemes(page)).filter(
      (t) => t.industries.length > 0 && t.industries.every((i) => i.stores < 3),
    )[0]!;
    await page.goto(`/themes/${small.slug}`);
    await expect(page.locator('#who')).toContainText('too few to call a pattern');
    await expect(page.locator('#who .who__pct')).toHaveCount(0);
  });
});

test.describe('stores on a theme', () => {
  test('lists every hand-picked store and narrows by industry', async ({ page }) => {
    await prepare(page);
    const { theme } = await api<{ theme: ApiTheme }>(page, '/themes/prestige');
    await page.goto('/themes/prestige/stores');
    await expect(page.locator('h1')).toHaveText('Stores on Prestige');
    await expect(page.locator('.store-card')).toHaveCount(Math.min(48, theme.curated_store_count));
    await expect(page.locator('meta[name="robots"][content*="noindex"]')).toHaveCount(0);

    const top = theme.industries[0]!;
    await page.locator('.ts__sells a', { hasText: top.name }).click();
    await page.waitForURL(new RegExp(`sells=${top.slug}`));
    await expect(page.locator('.store-card')).toHaveCount(top.stores);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      'href',
      /\/themes\/prestige\/stores$/,
    );
  });

  test('small galleries are not indexed: the theme page shows the same stores', async ({
    page,
  }) => {
    await prepare(page);
    const small = (await allThemes(page)).find(
      (t) => t.curated_store_count > 0 && t.curated_store_count < MIN_GALLERY_STORES,
    );
    test.skip(!small, 'every theme has enough stores');
    await page.goto(`/themes/${small!.slug}/stores`);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  });
});
