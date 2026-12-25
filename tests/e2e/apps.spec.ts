import { expect, test } from '@playwright/test';
import { expectHealthyPage, prepare } from './helpers';

/**
 * Apps area: the job board and ranking on /apps, every job by goal, the buyer's page for one job
 * (short answer, comparison table, captures, checks, industries) and the app page (answers, plans,
 * stores, alternatives, sources). Runs at 390px and 1440px (see playwright.config.ts).
 */

const ROUTES = [
  '/apps',
  '/apps?view=grid',
  '/apps?category=reviews&sort=rating',
  '/apps?q=reviews',
  '/apps?q=zzzz-no-such-app',
  '/apps?p=2',
  '/apps/categories',
  '/apps/categories/reviews',
  '/apps/categories/reviews?device=mobile',
  '/apps/categories/analytics',
  '/apps/categories/privacy-and-security',
  '/apps/categories/accounts-and-login',
  '/apps/judgeme',
  '/apps/judgeme?device=mobile',
  '/apps/judgeme?p=2',
  '/apps/klaviyo',
  '/apps/appstlesubscriptions',
  '/apps/helpdesk',
  '/apps/rebuy',
  '/apps/retention-com',
  '/apps/easylocation',
];

test.describe('apps pages are healthy', () => {
  for (const path of ROUTES) {
    test(path, async ({ page }) => {
      await expectHealthyPage(page, path);
    });
  }

  test('unknown app and category slugs are 404s', async ({ page }) => {
    await expectHealthyPage(page, '/apps/not-a-real-app', { status: 404 });
    await expectHealthyPage(page, '/apps/categories/not-a-category', { status: 404 });
  });
});

/** Rank number shown in a row ("#2" → 2). */
const rankOf = (text: string) => Number(text.trim().replace(/^#/, ''));
/** Share shown in a row ("8.8% of stores" → 8.8). */
const pctOf = (text: string) => Number(/[\d.]+/.exec(text)?.[0]);
/** Store count shown in a row ("1,234 stores" → 1234). */
const storesOf = (text: string) => Number(text.replace(/[^\d]/g, ''));

test.describe('apps index', () => {
  test('leads with the jobs: the most used app for each, with its price', async ({ page }) => {
    await prepare(page);
    await page.goto('/apps');
    const jobs = page.locator('.board__job');
    expect(await jobs.count()).toBe(10);
    // Most needed job first, and its apps in order of use.
    await expect(jobs.first().locator('h3')).toHaveText('Email & SMS');
    const reviews = jobs.filter({ has: page.locator('a[href="/apps/categories/reviews"]') });
    await expect(reviews.locator('.bapp').first()).toHaveAttribute('href', '/apps/judgeme');
    await expect(reviews.locator('.bapp').first()).toContainText('Free plan, then $15/mo');
    for (const job of await jobs.all()) {
      const shares = (await job.locator('.bapp__share').allTextContents()).map(pctOf);
      expect(shares).toEqual([...shares].sort((x, y) => y - x));
    }
    // What a percentage means is said once, above the board.
    await expect(page.locator('.jobs .sh__desc')).toContainText(/share of [\d,]+ scanned stores/);
    // The board comes before the full ranking.
    const y = async (sel: string) => (await page.locator(sel).first().boundingBox())!.y;
    expect(await y('.board')).toBeLessThan(await y('.rtable'));
  });

  test('finds an app by name from the top of the page', async ({ page }) => {
    await prepare(page);
    await page.goto('/apps');
    await page.locator('.find input').fill('judge');
    await page.locator('.find button').click();
    await expect(page).toHaveURL(/\/apps\?q=judge/);
    await expect(page.locator('h1')).toContainText('judge');
    await expect(page.locator('.rrow a[href="/apps/judgeme"]')).toBeVisible();
    // Results come first: the job board steps aside.
    await expect(page.locator('.board')).toHaveCount(0);
  });

  test('ranks come from usage: equal usage shares a rank (1, 2, 2, 4)', async ({ page }) => {
    await prepare(page);
    await page.goto('/apps');
    const ranks = (await page.locator('.rrow__rank').allTextContents()).map(rankOf);
    const stores = (await page.locator('.rrow__stores').allTextContents()).map(storesOf);
    expect(ranks.length).toBeGreaterThan(20);
    expect(ranks[0]).toBe(1);
    // Page 1 sorted by use holds every app ranked above any of its rows.
    stores.forEach((s, i) => expect(ranks[i]).toBe(1 + stores.filter((o) => o > s).length));
    // There are ties in the data, so some rank repeats.
    expect(new Set(ranks).size).toBeLessThan(ranks.length);
    await expect(page.locator('.rrow__rank').first()).toHaveText('#1');
  });

  test('category filter narrows the rows and ranks within the category', async ({ page }) => {
    await prepare(page);
    await page.goto('/apps');
    const all = await page.locator('.rrow').count();
    expect(all).toBeGreaterThan(20);

    await page.goto('/apps?category=reviews');
    const rows = page.locator('.rrow');
    const n = await rows.count();
    expect(n).toBeGreaterThan(0);
    expect(n).toBeLessThan(all);
    for (const cat of await page.locator('.rrow__cat').allTextContents())
      expect(cat).toContain('Reviews');
    await expect(page.locator('.fbar__pills [aria-current="true"]')).toContainText('Reviews');
    await expect(page.locator('.rrow__rank').first()).toHaveText('#1');
    // The buyer's page for the job is one click away.
    await expect(page.locator('.catctx a[href="/apps/categories/reviews"]')).toBeVisible();
  });

  test('category pills keep the other URL state', async ({ page }) => {
    await prepare(page);
    await page.goto('/apps?sort=rating');
    await page.locator('.fbar__pills a', { hasText: 'Subscriptions' }).click();
    await expect(page).toHaveURL(/category=subscriptions/);
    await expect(page).toHaveURL(/sort=rating/);
  });

  test('search narrows the list and keeps filters', async ({ page }) => {
    await prepare(page);
    await page.goto('/apps?sort=rating');
    const box = page.locator('.fbar__search input[type="search"]');
    await box.fill('reviews');
    await box.press('Enter');
    await expect(page).toHaveURL(/q=reviews/);
    await expect(page).toHaveURL(/sort=rating/);
    const n = await page.locator('.rrow').count();
    expect(n).toBeGreaterThan(0);
    expect(n).toBeLessThan(60); // one page of the full ranking

    await page.goto('/apps?q=zzzz-no-such-app');
    await expect(page.locator('.empty')).toContainText('No apps match');
  });

  test('grid view shows apps in place and lists the ones without a picture', async ({ page }) => {
    await prepare(page);
    await page.goto('/apps?view=grid');
    // Every app of the page is in one of the two lists (a fresh seed has no captures yet).
    const cards = await page.locator('.capcard').count();
    const plain = await page.locator('.plain__row').count();
    expect(cards + plain).toBe(24);
    if (cards > 0) {
      const card = page.locator('.capcard').first();
      await expect(card.locator('.pin img')).toHaveAttribute('src', /\/media\//);
      await expect(card.locator('.pin__tag')).toBeVisible();
    }
  });

  test('pagination reaches the end of the ranking', async ({ page }) => {
    await prepare(page);
    await page.goto('/apps?p=2');
    await expect(page.locator('.pager__status')).toContainText('61–');
    await expect(page.locator('.rrow')).not.toHaveCount(0);
  });
});

test.describe('app categories', () => {
  test('every job is listed under a goal with what it does', async ({ page }) => {
    await prepare(page);
    await page.goto('/apps/categories');
    const goals = page.locator('.goal:has(.board)');
    expect(await goals.count()).toBeGreaterThanOrEqual(5);
    const jobs = page.locator('.board__job');
    expect(await jobs.count()).toBeGreaterThanOrEqual(20);
    // Email leads the first goal; each job says what those apps do.
    await expect(jobs.first().locator('h3')).toHaveText('Email & SMS');
    expect(await page.locator('.board__does').count()).toBe(await jobs.count());
    // No category goes missing: the small ones are plain links.
    const { data } = await (await page.request.get('/api/v1/app-categories')).json();
    const small = await page.locator('.small__link').count();
    expect((await jobs.count()) + small).toBe(data.items.length);
  });

  test('a job page answers first, then compares', async ({ page }) => {
    await prepare(page);
    await page.goto('/apps/categories/reviews');
    await expect(page.locator('h1')).toHaveText(/^Reviews apps: what [\d,]+ stores chose$/);
    // The short answer: most used, best rated, free plan, cheapest.
    for (const key of ['used', 'rated', 'free', 'cheapest'])
      await expect(page.locator(`[data-pick="${key}"]`)).toHaveCount(1);
    const lead = page.locator('.pick', { has: page.locator('[data-pick="used"]') });
    await expect(lead.locator('.pick__name')).toHaveText('Judge.me');
    // The table follows the API's ranks and folds the long tail.
    const ranks = (await page.locator('#ranking .rrow__rank').allTextContents()).map(rankOf);
    const known = ranks.filter((r) => !Number.isNaN(r));
    expect(known.length).toBeGreaterThan(10);
    expect(known[0]).toBe(1);
    expect(known).toEqual([...known].sort((x, y) => x - y));
    await expect(page.locator('#ranking .rrow:visible')).toHaveCount(10);
    await page.locator('#ranking summary').click();
    await expect(page.locator('#ranking .rrow:visible')).toHaveCount(ranks.length);
    // Written advice for this job, what each industry chose, and head-to-head pages.
    expect(await page.locator('.check').count()).toBeGreaterThanOrEqual(3);
    expect(await page.locator('.ind tbody tr').count()).toBeGreaterThanOrEqual(8);
    await expect(page.locator('#compare a[href^="/compare/"]').first()).toBeVisible();
  });

  test('jobs that work in the background have no empty picture block', async ({ page }) => {
    await prepare(page);
    await page.goto('/apps/categories/privacy-and-security');
    await expect(page.locator('#where')).toHaveCount(0);
    await expect(page.locator('#ranking .rrow').first()).toBeVisible();
  });

  test('folded categories lead to the bigger one', async ({ page }) => {
    await prepare(page);
    await page.goto('/apps/categories/gifts-other');
    await expect(page).toHaveURL(/\/apps\/categories\/upsell-and-bundles$/);
  });

  test('a category with too few apps is not offered to search engines', async ({ page }) => {
    await prepare(page);
    await page.goto('/apps/categories/accounts-and-login');
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
    await page.goto('/apps/categories/reviews');
    await expect(page.locator('meta[name="robots"][content*="noindex"]')).toHaveCount(0);
  });
});

test.describe('app detail', () => {
  test('the first screen answers price, rating, use and rank', async ({ page }) => {
    await prepare(page);
    await page.goto('/apps/judgeme');
    await expect(page.locator('h1')).toHaveText('Judge.me');
    await expect(page.locator('.head__what')).toContainText('A reviews app');
    const answer = (label: string) =>
      page.locator('.answers__item', { has: page.locator('dt', { hasText: label }) }).locator('dd');
    await expect(answer('Price')).toContainText('Free plan');
    await expect(answer('Price')).toContainText('paid plans from $15 a month');
    await expect(answer('Rating')).toContainText('5.0');
    await expect(answer('Rating')).toContainText('50,275 App Store reviews');
    await expect(answer('Stores running it')).toContainText(/% of the [\d,]+ we scanned/);
    await expect(answer('Rank by use')).toContainText('#1');
    // Everything above fits the first screen, with the way to install it.
    const box = await page.locator('.cta .btn').boundingBox();
    expect(box!.y + box!.height).toBeLessThan(page.viewportSize()!.height);
  });

  test('plans, stores by name, alternatives and sources follow', async ({ page }) => {
    await prepare(page);
    await page.goto('/apps/judgeme');
    await expect(page.locator('.plan')).toHaveCount(2);
    await expect(page.locator('.plan').first()).toContainText('Free');
    await expect(page.locator('.names__link')).toHaveCount(24);
    // One line of difference for each alternative.
    const alts = page.locator('.alt');
    expect(await alts.count()).toBeGreaterThanOrEqual(3);
    for (const line of await page.locator('.alt__diff').allTextContents())
      expect(line.trim().length).toBeGreaterThan(10);
    await expect(page.locator('a[href="/alternatives/judgeme"]')).toBeVisible();
    await expect(page.locator('a[href^="/compare/"]').first()).toBeVisible();
    await expect(page.locator('.sources')).toContainText('checked 17 Nov 2026');
    // JSON-LD: listing facts and prices, never the App Store's rating as our own.
    const ld = await page.locator('script[type="application/ld+json"]').textContent();
    const types: { '@type': string; [key: string]: any }[] = JSON.parse(ld!)['@graph'];
    const app = types.find((o) => o['@type'] === 'SoftwareApplication')!;
    expect(app.offers.length).toBe(2);
    expect(app.aggregateRating).toBeUndefined();
    expect(types.some((o) => o['@type'] === 'BreadcrumbList')).toBe(true);
  });

  test('compare links only point at curated pairs that have a page', async ({ page, request }) => {
    await prepare(page);
    await page.goto('/apps/judgeme');
    // Alternatives without a curated comparison get no compare link.
    const { data } = await (await request.get('/api/v1/alternatives/judgeme')).json();
    const without = data.items.filter((i: { compare_available: boolean }) => !i.compare_available);
    expect(without.length).toBeGreaterThan(0);
    for (const i of without)
      await expect(page.locator(`a[href="${i.compare_href}"]`), i.compare_href).toHaveCount(0);
    const hrefs = [
      ...new Set(
        await page
          .locator('a[href^="/compare/"]')
          .evaluateAll((els) => els.map((e) => e.getAttribute('href') ?? '')),
      ),
    ];
    expect(hrefs.length).toBeGreaterThan(0);
    for (const href of hrefs) expect((await request.get(href)).status(), href).toBe(200);
  });

  test('nothing links to the unmatched trustpilot app', async ({ page }) => {
    await prepare(page);
    for (const path of ['/apps', '/apps/categories', '/apps/categories/reviews', '/apps/judgeme']) {
      await page.goto(path);
      await expect(page.locator('a[href="/apps/trustpilot"]'), path).toHaveCount(0);
    }
  });

  test('captures open the store page at the section, on both devices', async ({ page }) => {
    await prepare(page);
    for (const device of ['desktop', 'mobile']) {
      await page.goto(`/apps/judgeme${device === 'mobile' ? '?device=mobile' : ''}`);
      await expect(page.locator('#where a.capcard').first()).toHaveAttribute(
        'href',
        new RegExp(`^/stores/[^?]+\\?page=\\w+&device=${device}#section-\\d+$`),
      );
      await expect(page.locator('#where .pin__tag').first()).toContainText('Judge.me');
    }
    // Old links to one picture still open the page.
    expect((await page.goto('/apps/judgeme?seen=1'))?.status()).toBe(200);
  });

  test('an app that draws nothing on the page is shown on a store that runs it', async ({
    page,
  }) => {
    await prepare(page);
    await page.goto('/apps/helpdesk');
    await expect(page.locator('#where')).toHaveCount(0);
    const shot = page.locator('.head__shot');
    if ((await shot.count()) > 0) {
      await expect(shot.locator('.tag')).toContainText('Gorgias');
      await expect(shot.locator('figcaption a')).toHaveAttribute('href', /^\/stores\//);
    }
    await expect(page.locator('.names__link').first()).toBeVisible();
  });

  test('klaviyo links to its official listing without affiliate labelling', async ({ page }) => {
    await prepare(page);
    await page.goto('/apps/klaviyo');
    const cta = page.locator('.cta a').first();
    await expect(cta).toHaveAttribute('href', /apps\.shopify\.com/);
    await expect(cta).not.toHaveAttribute('rel', /sponsored/);
    await expect(cta).toContainText('Install on Shopify');
    // The note under the button is for affiliate links only.
    await expect(page.locator('.cta__note')).toHaveCount(0);
  });

  test('appstle affiliate CTA is sponsored and labelled', async ({ page }) => {
    await prepare(page);
    await page.goto('/apps/appstlesubscriptions');
    const cta = page.locator('.cta a').first();
    await expect(cta).toHaveAttribute('href', /^\/go\/\d+$/);
    await expect(cta).toHaveAttribute('rel', /sponsored/);
    await expect(page.locator('.cta__note')).toContainText('Affiliate link');
  });

  test('an app we know little about gets a short, honest page', async ({ page }) => {
    await prepare(page);
    await page.goto('/apps/retention-com');
    await expect(page.locator('.answers')).toContainText('no price on record');
    await expect(page.locator('.answers')).toContainText('no rating on record');
    await expect(page.locator('.plan')).toHaveCount(0);
    await expect(page.locator('.names__link').first()).toBeVisible();
    await expect(page.locator('.sources')).toContainText(/App Store listing/);
    const ld = await page.locator('script[type="application/ld+json"]').textContent();
    const app = JSON.parse(ld!)['@graph'].find(
      (o: { '@type': string }) => o['@type'] === 'SoftwareApplication',
    );
    expect(app.aggregateRating).toBeUndefined();
    expect(app.offers).toBeUndefined();
  });

  test('alias slugs redirect permanently to the canonical app', async ({ request }) => {
    const res = await request.get('/apps/boldupsell', { maxRedirects: 0 });
    expect(res.status()).toBe(301);
    expect(res.headers()['location']).toMatch(/\/apps\/product-upsell$/);
    // Two names for one app, joined in data/curation/apps.json.
    const merged = await request.get('/apps/amp-back-in-stock', { maxRedirects: 0 });
    expect(merged.headers()['location']).toMatch(/\/apps\/backinstock$/);
  });
});
