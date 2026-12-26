import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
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

interface ListedApp {
  slug: string;
  short_name: string;
  category_rank: number;
}
/** The most used apps of a job, from the API: who leads changes with every count. */
async function ranked(request: APIRequestContext, job: string): Promise<ListedApp[]> {
  const res = await request.get(`/api/v1/apps?category=${job}&sort=usage&limit=10`);
  return (await res.json()).data.items;
}
const isPhone = (page: Page) => (page.viewportSize()?.width ?? 0) < 640;

test.describe('apps index', () => {
  test('leads with the jobs: the most used app for each, then a free pick, with prices', async ({
    page,
    request,
  }) => {
    await prepare(page);
    await page.goto('/apps');
    const jobs = page.locator('.board__job');
    expect(await jobs.count()).toBe(10);
    // Most needed job first, and its apps in order of use.
    await expect(jobs.first().locator('h3')).toHaveText('Email and SMS');
    const reviews = jobs.filter({ has: page.locator('a[href="/apps/categories/reviews"]') });
    const [leader] = await ranked(request, 'reviews');
    await expect(reviews.locator('.bapp').first()).toHaveAttribute('href', `/apps/${leader!.slug}`);
    await expect(reviews.locator('.bapp').first()).toContainText('Most used');
    await expect(reviews.locator('a[href="/apps/judgeme"]')).toContainText('Free, then $15/mo');
    for (const job of await jobs.all()) {
      // Three different apps, each with the reason it is there and its share of stores.
      const hrefs = await job
        .locator('.bapp')
        .evaluateAll((els) => els.map((e) => e.getAttribute('href')));
      expect(new Set(hrefs).size).toBe(hrefs.length);
      for (const why of await job.locator('.bapp__why').allTextContents())
        expect(why).toMatch(/^(Most used|Second|Third|Also used|Free pick|New since)/);
      const shares = (await job.locator('.bapp__share').allTextContents()).map(pctOf);
      expect(shares[0]).toBe(Math.max(...shares));
    }
    // What a percentage means is said once, above the board.
    await expect(page.locator('.jobs .sh__desc')).toContainText(
      /share of the [\d,]+ stores we picked/,
    );
    // Every industry has its own list of apps.
    await expect(page.locator('.sell__list a')).toHaveCount(14);
    // The board comes before the full ranking.
    const y = async (sel: string) => (await page.locator(sel).first().boundingBox())!.y;
    expect(await y('.board')).toBeLessThan(await y('.rtable'));
  });

  test('names and prices are never cut off', async ({ page }) => {
    await prepare(page);
    for (const width of [360, 1024, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      for (const path of ['/apps', '/apps/categories']) {
        await page.goto(path);
        const cut = await page
          .locator('.bapp__name, .bapp__price, .rrow__name, .rrow__price')
          .evaluateAll((els) =>
            els
              .filter((el) => el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0)
              .map((el) => el.textContent?.trim()),
          );
        expect(cut, `${path} at ${width}px`).toEqual([]);
      }
    }
  });

  test('says how many apps are left after filtering', async ({ page, request }) => {
    await prepare(page);
    await page.goto('/apps');
    await expect(page.locator('.fbar__total')).toBeHidden();
    await page.goto('/apps?category=reviews&price=free');
    const res = await request.get('/api/v1/apps?category=reviews&price=free&limit=1');
    const { total } = (await res.json()).meta.pagination;
    await expect(page.locator('.fbar__total')).toBeVisible();
    await expect(page.locator('.fbar__total')).toContainText(`${total}`);
  });

  test('the phone sheet stays open while you choose, price and rating first', async ({ page }) => {
    test.skip(!isPhone(page), 'wide screens have dropdowns');
    await prepare(page);
    await page.goto('/apps');
    await page.getByRole('button', { name: 'Filters' }).click();
    const sheet = page.locator('#filter-sheet');
    await expect(sheet.locator('.fsheet__group').nth(0)).toContainText('Price');
    await expect(sheet.locator('.fsheet__group').nth(1)).toContainText('Rating');
    const show = sheet.locator('.fsheet__show');
    const count = async () => Number(/[\d,]+/.exec((await show.textContent()) ?? '')?.[0]);
    const all = await count();
    await sheet.getByRole('link', { name: 'Has a free plan' }).click();
    await expect(show).toHaveText(/^Show \d+ apps?$/);
    const free = await count();
    expect(free).toBeLessThan(all);
    await sheet.getByRole('link', { name: '4.8 and up' }).click();
    await expect(sheet.getByRole('link', { name: '4.8 and up' })).toHaveAttribute(
      'aria-current',
      'true',
    );
    await expect(show).toHaveText(/^Show \d+ apps?$/);
    await expect.poll(count).toBeLessThan(free);
    await expect(sheet).toBeVisible();
    const left = await count();
    await show.click();
    await expect(page).toHaveURL(/price=free&rating=4\.8/);
    await expect(page.locator('.fbar__total')).toContainText(`${left}`);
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

  test('filters in place: no reload, the jobs stay, back undoes it', async ({ page }) => {
    await prepare(page);
    await page.goto('/apps');
    await page.evaluate(() => ((window as { kept?: boolean }).kept = true));
    await page.locator('.fbar__pills a', { hasText: 'Reviews' }).first().click();
    await expect(page).toHaveURL(/category=reviews/);
    await expect(page.locator('#all h2').first()).toHaveText('Reviews apps');
    await expect(page.locator('h1')).toHaveCount(1);
    await expect(page.locator('.board')).toBeVisible();
    expect(await page.evaluate(() => (window as { kept?: boolean }).kept)).toBe(true);
    await page.goBack();
    await expect(page.locator('#all h2').first()).toContainText('ranked by use');
    expect(await page.evaluate(() => (window as { kept?: boolean }).kept)).toBe(true);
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
    await expect(jobs.first().locator('h3')).toHaveText('Email and SMS');
    expect(await page.locator('.board__does').count()).toBe(await jobs.count());
    // No category goes missing: the small ones are plain links.
    const { data } = await (await page.request.get('/api/v1/app-categories')).json();
    const small = await page.locator('.small__link').count();
    expect((await jobs.count()) + small).toBe(data.items.length);
  });

  test('a job page answers first, then compares', async ({ page, request }) => {
    await prepare(page);
    await page.goto('/apps/categories/reviews');
    await expect(page.locator('h1')).toHaveText(/^Reviews apps: what [\d,]+ stores chose$/);
    // The short answer: most used, best rated, free plan, cheapest.
    for (const key of ['used', 'rated', 'free', 'cheapest'])
      await expect(page.locator(`[data-pick="${key}"]`)).toHaveCount(1);
    const lead = page.locator('.pick[data-pick="used"]');
    const [leader] = await ranked(request, 'reviews');
    await expect(lead.locator('.pick__name')).toHaveText(leader!.short_name);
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

  test('the ranking sorts and narrows in place', async ({ page }) => {
    await prepare(page);
    await page.goto('/apps/categories/reviews');
    const tools = page.locator('[data-tools]');
    const rows = page.locator('#ranking .rrow:visible');
    const total = await page.locator('#ranking .rrow').count();
    await tools.getByRole('button', { name: 'Best rated' }).click();
    await expect(rows).toHaveCount(total);
    await expect(rows.first()).toContainText('5.0');
    await tools.getByRole('button', { name: 'Free plan' }).click();
    const free = await rows.count();
    expect(free).toBeLessThan(total);
    await expect(tools.getByRole('status')).toHaveText(`${free} of ${total} apps`);
    await tools.getByRole('button', { name: 'Most used' }).click();
    const ranks = (await rows.locator('.rrow__rank').allTextContents())
      .map(rankOf)
      .filter((r) => !Number.isNaN(r));
    expect(ranks).toEqual([...ranks].sort((x, y) => x - y));
  });

  test('answers common questions, and says the same in the structured data', async ({ page }) => {
    await prepare(page);
    for (const path of ['/apps/categories/reviews', '/apps/judgeme']) {
      await page.goto(path);
      const asked = await page.locator('#questions h3').allTextContents();
      expect(asked.length, path).toBeGreaterThanOrEqual(3);
      const ld = await page.locator('script[type="application/ld+json"]').textContent();
      const faq = JSON.parse(ld!)['@graph'].find(
        (o: { '@type': string }) => o['@type'] === 'FAQPage',
      );
      expect(faq.mainEntity.map((q: { name: string }) => q.name)).toEqual(
        asked.map((q) => q.trim()),
      );
    }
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
  test('the first screen answers price, rating, use and the main alternative', async ({
    page,
    request,
  }) => {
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
    const rank = (await ranked(request, 'reviews')).find((a) => a.slug === 'judgeme');
    await expect(answer('Stores running it')).toContainText(/^\s*\d+ of [\d,]+/);
    await expect(answer('Stores running it')).toContainText(
      `number ${rank!.category_rank} of 29 reviews apps`,
    );
    await expect(answer('Most common in')).toContainText(/% of these stores run it/);
    const rival = page.getByRole('complementary', { name: 'Main alternative' });
    await expect(rival).toContainText(/Pick it instead if you want .+\./);
    await expect(rival.getByRole('link', { name: 'Compare the two' })).toHaveAttribute(
      'href',
      /^\/compare\//,
    );
    // Everything above fits the first screen, with the way to install it.
    const box = await page.locator('.cta .btn').boundingBox();
    expect(box!.y + box!.height).toBeLessThan(page.viewportSize()!.height);
  });

  test('plans, stores by name, alternatives and sources follow', async ({ page, request }) => {
    await prepare(page);
    await page.goto('/apps/judgeme');
    await expect(page.locator('.plan')).toHaveCount(2);
    await expect(page.locator('.plan').first()).toContainText('Free');
    const { data } = await (await request.get('/api/v1/apps/judgeme')).json();
    // Some stores by name, the others one tap away.
    await expect(page.locator('.names__link')).toHaveCount(Math.min(12, data.stores.total));
    await expect(page.locator('a[href="/apps/judgeme/stores"]').first()).toBeVisible();
    // Who it is for and who should look further, each with a number.
    await expect(page.locator('[data-fit="yes"] li').first()).toContainText(/\d/);
    expect(await page.locator('.inds li').count()).toBeGreaterThanOrEqual(8);
    // One line of difference for each alternative.
    const alts = page.locator('.alt');
    expect(await alts.count()).toBeGreaterThanOrEqual(3);
    for (const line of await page.locator('.alt__diff').allTextContents())
      expect(line.trim().length).toBeGreaterThan(10);
    await expect(page.locator('a[href="/alternatives/judgeme"]').first()).toBeVisible();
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

  test('the parts of the page stay one tap away while you read', async ({ page }) => {
    await prepare(page);
    await page.goto('/apps/judgeme');
    const bar = page.getByRole('navigation', { name: 'On this page' });
    await bar.getByRole('link', { name: 'Alternatives' }).click();
    await expect(page).toHaveURL(/#alternatives$/);
    await expect(bar).toBeInViewport();
    await expect(bar.locator('[aria-current]')).toHaveText('Alternatives');
    // The heading is not hidden under the bar.
    const head = await page.locator('#alts-title').boundingBox();
    const line = await bar.boundingBox();
    expect(head!.y).toBeGreaterThanOrEqual(line!.y + line!.height);
    for (const href of await bar
      .locator('a')
      .evaluateAll((els) => els.map((e) => e.getAttribute('href')!)))
      await expect(page.locator(href), href).toHaveCount(1);
  });

  test('counts the same stores in every sentence and says who says what', async ({ page }) => {
    await prepare(page);
    await page.goto('/apps/judgeme');
    const text = (await page.locator('main').innerText()).replace(/\s+/g, ' ');
    const totals = [
      ...text.matchAll(/(?:of the|all) ([\d,]+) (?:stores(?! running| that run)|we checked)/g),
    ];
    expect(totals.length).toBeGreaterThan(1);
    expect(new Set(totals.map((m) => m[1])).size).toBe(1);
    expect(text).not.toMatch(/pets stores|scanned/);
    await expect(page.getByRole('heading', { name: 'What its maker says it does' })).toBeVisible();
    // A plan lists what it includes, not the rest of the App Store page.
    await page.goto('/apps/loox');
    const plans = await page.locator('#plans').innerText();
    expect(plans).not.toMatch(/See all pricing options|charges are billed|\([\d,]+\)/);
    // A short ending stays on the line of its name.
    await page.goto('/apps/global-e-crossborder');
    expect(await page.locator('h1').textContent()).toBe('Global-\u2060e');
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
      // Only photographs count: a database without them has no such block (CI marks its own).
      test.skip((await page.locator('#where').count()) === 0, 'no captured sections here');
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

  test('appstle affiliate CTA is sponsored and labeled', async ({ page }) => {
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
    await expect(page.locator('.answers')).toContainText('Price not listed');
    await expect(page.locator('.answers')).toContainText('Rating not listed');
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
