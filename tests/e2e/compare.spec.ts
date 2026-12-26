import { expect, test, type Page } from '@playwright/test';
import { expectHealthyPage, expectNoHorizontalOverflow, prepare } from './helpers';

/**
 * Comparisons and alternatives. Runs at 390px and 1440px (see playwright.config.ts).
 * Only curated popular pairs have a /compare page (owner decision); every other pair is a 404.
 * Curated pairs used here: judgeme-vs-yotpo (apps with sections on both), dawn-vs-prestige (a free
 * and a paid theme), dawn-vs-horizon (themes by one maker), helpdesk-vs-zendesk (nothing on the
 * page to show, one side without a price), attentive-vs-klaviyo (most stores of one run the other),
 * orbe-vs-weglot (two different jobs). junip-vs-loox is two valid apps but not curated.
 */

const ROUTES = [
  '/compare',
  '/compare?kind=theme',
  '/compare?group=apps-reviews',
  '/compare/judgeme-vs-yotpo',
  '/compare/dawn-vs-prestige',
  '/compare/helpdesk-vs-zendesk',
  '/compare/attentive-vs-klaviyo',
  '/compare/dawn-vs-horizon?page=product&device=mobile',
  '/alternatives',
  '/alternatives?kind=app',
  '/alternatives?q=klav',
  '/alternatives/klaviyo',
  '/alternatives/recharge',
  '/alternatives/prestige',
];

const isPhone = (page: Page) => (page.viewportSize()?.width ?? 0) < 768;

test.describe('compare and alternatives pages are healthy', () => {
  for (const path of ROUTES) {
    test(path, async ({ page }) => {
      await expectHealthyPage(page, path);
    });
  }

  test('both sides stay readable at 360px', async ({ page }) => {
    await prepare(page);
    await page.setViewportSize({ width: 360, height: 740 });
    for (const path of [
      '/compare/judgeme-vs-yotpo',
      '/compare/dawn-vs-prestige',
      '/compare/essential-announcement-bar-vs-essential-countdown-timer',
    ]) {
      await page.goto(path);
      await expectNoHorizontalOverflow(page);
      const row = page.locator('#differences tbody tr').first();
      const [a, b] = [row.locator('td').nth(0), row.locator('td').nth(1)];
      const [boxA, boxB] = [await a.boundingBox(), await b.boundingBox()];
      expect(boxA!.width, path).toBeGreaterThan(140);
      expect(boxB!.width, path).toBeGreaterThan(140);
      expect(Math.abs(boxA!.y - boxB!.y), 'values sit next to each other').toBeLessThan(2);
    }
  });
});

test.describe('compare routing', () => {
  test('a reversed curated pair 301s to the canonical order', async ({ request }) => {
    const res = await request.get('/compare/yotpo-vs-judgeme', { maxRedirects: 0 });
    expect(res.status()).toBe(301);
    expect(new URL(res.headers()['location'] ?? '', 'http://x').pathname).toBe(
      '/compare/judgeme-vs-yotpo',
    );
  });

  test('a valid pair that is not curated is a 404 that still helps', async ({ page, request }) => {
    await expectHealthyPage(page, '/compare/junip-vs-loox', { status: 404 });
    await expect(page.locator('h1')).toHaveText('Junip vs Loox');
    await expect(page.getByText(/^A quick comparison from the main facts/)).toBeVisible();
    await expect(page.locator('main a[href="/apps/loox"]').first()).toBeVisible();
    // Reversed, it is still a 404 (no redirect to a page that doesn't exist).
    const res = await request.get('/compare/loox-vs-junip', { maxRedirects: 0 });
    expect(res.status()).toBe(404);
  });

  test('unknown, mixed and identical pairs are 404s', async ({ page, request }) => {
    await expectHealthyPage(page, '/compare/judgeme-vs-not-an-app', { status: 404 });
    for (const path of ['/compare/dawn-vs-klaviyo', '/compare/loox-vs-loox'])
      expect((await request.get(path, { maxRedirects: 0 })).status(), path).toBe(404);
  });
});

test.describe('the picker', () => {
  test('works without JS, with names or the start of one', async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto('/compare');
    await page.locator('#picker-a').fill('yotpo');
    await page.locator('#picker-b').fill('Judge.me');
    await page.getByRole('button', { name: 'Compare', exact: true }).click();
    await expect(page).toHaveURL(/\/compare\/judgeme-vs-yotpo$/);
    await expect(page.locator('h1')).toContainText('Judge.me');
    await context.close();
  });

  test('any two without a page are compared on the spot, by the same rules', async ({ page }) => {
    await expectHealthyPage(page, '/compare?a=fera&b=judgeme');
    await expect(page.locator('h1')).toHaveText('Fera vs Judge.me');
    await expect(page).toHaveTitle(/^Fera vs Judge\.me/);
    const answer = page.getByRole('status');
    await expect(answer.getByRole('heading', { name: 'Pick Fera if you want' })).toBeVisible();
    await expect(answer.getByRole('heading', { name: 'Pick Judge.me if you want' })).toBeVisible();
    await expect(answer.getByRole('table')).toContainText('$15 a month');
    for (const href of ['/apps/judgeme', '/apps/fera', '/alternatives/judgeme'])
      await expect(answer.locator(`a[href="${href}"]`).first()).toBeVisible();
    await expect(answer.locator('a[href="/compare/judgeme-vs-yotpo"]')).toBeVisible();
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  });

  test('says when two apps do different jobs instead of naming a winner', async ({ page }) => {
    await expectHealthyPage(page, '/compare?a=judgeme&b=klaviyo');
    await expect(page.locator('.ph__desc')).toContainText('These two do different jobs');
    await expect(page.locator('#verdict')).toHaveCount(0);
    await expect(page.getByRole('status').getByRole('table')).toContainText('Email and SMS');
  });

  test('explains a mixed pick and a name it does not know', async ({ page }) => {
    await prepare(page);
    const mixed = await page.goto('/compare?a=klaviyo&b=dawn');
    expect(mixed?.status()).toBe(400);
    await expect(page.getByRole('alert')).toContainText('two apps or two themes');
    await page.goto('/compare?a=klaviyo&b=Not+A+Thing');
    await expect(page.getByRole('alert')).toContainText('Not A Thing');
  });

  test('suggests what each one has been compared with', async ({ page }) => {
    await prepare(page);
    await page.goto('/compare');
    await expect(page.locator('form[data-picker][data-ready]')).toHaveCount(1);
    const first = page.getByRole('combobox', { name: 'Compare' });
    await first.fill('judge');
    const list = page.getByRole('listbox', { name: 'Compare' });
    await expect(list.getByRole('option').first()).toContainText('Judge.me');
    await expect(list.getByRole('option', { name: /Klaviyo/ })).toHaveCount(0);
    await first.press('Enter');
    await expect(first).toHaveValue('Judge.me');
    // Focus moves on, and the other side starts with the ones Judge.me has a page with.
    const second = page.getByRole('combobox', { name: 'With' });
    await expect(second).toBeFocused();
    const partners = page.getByRole('listbox', { name: 'With' });
    await expect(partners).toContainText('Full comparison with Judge.me');
    await expect(partners.getByRole('option', { name: /Yotpo Reviews/ })).toBeVisible();
    await second.fill('dawn');
    await expect(partners.getByRole('option')).toHaveCount(0);
    await second.fill('yotpo');
    await second.press('Enter');
    await page.getByRole('button', { name: 'Compare', exact: true }).click();
    await expect(page).toHaveURL(/\/compare\/judgeme-vs-yotpo$/);
  });

  test('links straight to the comparisons of the one you picked', async ({ page }) => {
    await prepare(page);
    await page.goto('/compare');
    await expect(page.locator('form[data-picker][data-ready]')).toHaveCount(1);
    await page.locator('#picker-a').fill('Dawn');
    const next = page.locator('[data-picker-next]');
    await expect(next.locator('a[href="/compare/dawn-vs-prestige"]')).toBeVisible();
    // An app without comparisons of its own.
    await page.locator('#picker-a').fill('Fera');
    await expect(next.locator('a[href="/alternatives/fera"]')).toBeVisible();
  });
});

test.describe('the compare index', () => {
  test('asks questions, and every one has a page', async ({ page, request }) => {
    await prepare(page);
    await page.goto('/compare');
    await expect(page.getByText('Which reviews app should I use?')).toBeAttached();
    await expect(page.getByRole('link', { name: /Prestige worth \$400/ }).first()).toBeAttached();
    const hrefs = await page
      .locator('main ul a[href^="/compare/"]')
      .evaluateAll((els) => [...new Set(els.map((el) => el.getAttribute('href')!))]);
    expect(hrefs.length).toBeGreaterThan(20);
    for (const href of hrefs.slice(0, 12)) {
      const res = await request.get(href, { maxRedirects: 0 });
      expect(res.status(), href).toBe(200);
    }
  });

  test('a job shows its three main pairs and links the rest, in a light page', async ({
    page,
    request,
  }) => {
    await prepare(page);
    await page.goto('/compare');
    const reviews = page.locator('[data-job]', { hasText: 'Which reviews app should I use?' });
    if ((await reviews.getAttribute('open')) === null)
      await reviews.locator('summary').first().click();
    await expect(reviews.locator('.pix li')).toHaveCount(3);
    expect(await reviews.locator('.pix-more a').count()).toBeGreaterThan(1);
    // Opening one job shows every pair of it as a row, in place.
    await page.locator('.cmpi__jump a', { hasText: 'Reviews' }).click();
    await expect(page).toHaveURL(/group=apps-reviews/);
    await expect(page.locator('.pix-more')).toHaveCount(0);
    expect(await page.locator('.pix li').count()).toBeGreaterThan(4);
    // Without JavaScript and without a tap, every comparison is linked.
    const html = await (await request.get('/compare')).text();
    const list = await (await request.get('/api/v1/comparisons?limit=200')).json();
    for (const c of list.data.items) expect(html).toContain(`href="${c.href}"`);
  });

  test('both index pages stay light, and link every alternatives page that is indexed', async ({
    request,
  }) => {
    for (const path of ['/compare', '/alternatives']) {
      const html = await (await request.get(path)).text();
      // The dev server puts the styles in the page; the built one links them.
      const own = html.replace(/<style[^>]*>[\s\S]*?<\/style>/g, '');
      expect(own.length, path).toBeLessThan(150_000);
    }
    const html = await (await request.get('/alternatives')).text();
    const list = (await (await request.get('/api/v1/alternatives')).json()).data;
    for (const a of list.apps.filter((x: { stores: number }) => x.stores >= 5))
      expect(html).toContain(`href="${a.href}"`);
    for (const t of list.themes) expect(html).toContain(`href="${t.href}"`);
  });

  test('phones start with three jobs open, wide screens with all of them', async ({ page }) => {
    await prepare(page);
    await page.goto('/compare');
    const jobs = page.locator('[data-job]');
    const total = await jobs.count();
    expect(total).toBeGreaterThan(10);
    await expect(page.locator('[data-job][open]')).toHaveCount(isPhone(page) ? 3 : total);
  });
});

test.describe('a comparison', () => {
  test('answers first: when to pick which, with the numbers', async ({ page }) => {
    await prepare(page);
    await page.goto('/compare/judgeme-vs-yotpo');
    const verdict = page.locator('#verdict');
    await expect(verdict.getByRole('heading', { name: 'Pick Judge.me if you want' })).toBeVisible();
    await expect(
      verdict.getByRole('heading', { name: 'Pick Yotpo Reviews if you want' }),
    ).toBeVisible();
    await expect(verdict).toContainText('The better rating', { ignoreCase: true });
    await expect(verdict).toContainText(/from 50,275 reviews/);
    // The verdict comes before every table and picture.
    const top = await verdict.evaluate((el) => el.getBoundingClientRect().top + scrollY);
    const table = await page
      .locator('#differences')
      .evaluate((el) => el.getBoundingClientRect().top + scrollY);
    expect(top).toBeLessThan(table);
    expect(top).toBeLessThan(700);
  });

  test('gives both sides reasons, and names the industries it means', async ({ page }) => {
    await prepare(page);
    await page.goto('/compare/judgeme-vs-loox');
    const loox = page.locator('#verdict .vd__side--b');
    expect(await loox.locator('.vd__list li').count()).toBeGreaterThan(1);
    await expect(loox).not.toContainText('TikTok');
    await expect(page.locator('#who-title')).toHaveText(/^Judge\.me leads in all \d+ industries$/);
    await expect(page.locator('#pricing')).not.toContainText('See all pricing options');
    // Industries in the heading are in the chart without opening the rest.
    await page.goto('/compare/judgeme-vs-yotpo');
    const title = ((await page.locator('#who-title').textContent()) ?? '').toLowerCase();
    const shown = (await page.locator('.who__groups li:visible > a').allTextContents()).map((t) =>
      t.trim().toLowerCase(),
    );
    const named = (await page.locator('.who__groups li > a').allTextContents())
      .map((t) => t.trim().toLowerCase())
      .filter((name) => title.includes(`${name} `) || title.includes(`${name},`));
    for (const name of named) expect(shown, title).toContain(name);
  });

  test('says when stores run both, and when the two do different jobs', async ({ page }) => {
    await prepare(page);
    await page.goto('/compare/attentive-vs-klaviyo');
    await expect(page.locator('[data-shape="together"]')).toContainText('may not have to choose');
    await expect(page.getByText('Nothing we counted puts Attentive ahead')).toBeVisible();
    await page.goto('/compare/orbe-vs-weglot');
    await expect(page.locator('[data-shape="jobs"]')).toContainText('under Geolocation');
  });

  test('lists only rows that differ, and names the better side in words', async ({ page }) => {
    await prepare(page);
    await page.goto('/compare/judgeme-vs-yotpo');
    // The full list of facts is folded under them.
    await expect(page.locator('#facts table')).toBeHidden();
    const rows = page.locator('#differences > table tbody tr');
    expect(await rows.count()).toBeGreaterThan(3);
    for (const row of await rows.all()) {
      const [a, b] = await row.locator('.pt__value').allTextContents();
      expect(a?.trim()).not.toBe(b?.trim());
      expect(await row.locator('.pt__best').count()).toBeLessThanOrEqual(1);
    }
    const rating = rows.filter({ hasText: 'App Store rating' });
    await expect(rating.locator('td').first()).toContainText('Higher');
    // The same price on both is said once, below, not as a row.
    await expect(rows.filter({ hasText: 'Cheapest paid plan' })).toHaveCount(0);
    await expect(page.locator('#differences')).toContainText('start at $15 a month');
  });

  test('a theme pair opens on the same page of a store on each', async ({ page }) => {
    await prepare(page);
    await page.goto('/compare/dawn-vs-prestige');
    const stage = page.locator('[data-stage]');
    const home = stage.locator('[data-stage-frame="home"]');
    await expect(home.locator('img')).toHaveCount(2);
    const boxes = await Promise.all([0, 1].map((i) => home.locator('.pic').nth(i).boundingBox()));
    expect(Math.abs(boxes[0]!.y - boxes[1]!.y), 'side by side at every width').toBeLessThan(2);
    expect(boxes[0]!.y).toBeLessThan(500);
    await stage
      .getByRole('navigation', { name: 'Page' })
      .getByRole('link', { name: 'Product', exact: true })
      .click();
    await expect(stage.locator('[data-stage-frame="product"]')).toBeVisible();
    await expect(home).toBeHidden();
    await expect(page).toHaveURL(/page=product/);
    if (isPhone(page)) return;
    await stage.getByRole('group', { name: 'Device' }).getByRole('link', { name: 'Phone' }).click();
    await expect(stage).toHaveAttribute('data-device', 'mobile');
    await expect(page).toHaveURL(/page=product&device=mobile/);
  });

  test('the stage view comes from the query string', async ({ page }) => {
    await prepare(page);
    await page.goto('/compare/dawn-vs-prestige?page=product&device=mobile');
    await expect(page.locator('[data-stage-frame="product"]')).toBeVisible();
    await expect(page.locator('[data-stage]')).toHaveAttribute('data-device', 'mobile');
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      'href',
      /\/compare\/dawn-vs-prestige$/,
    );
  });

  test('on a phone the plans show one side at a time', async ({ page }) => {
    test.skip(!isPhone(page), 'side by side on wide screens');
    await prepare(page);
    await page.goto('/compare/judgeme-vs-yotpo');
    const plans = page.locator('#pricing');
    await expect(plans.locator('.dip__side--a')).toBeVisible();
    await expect(plans.locator('.dip__side--b')).toBeHidden();
    await plans.getByRole('group', { name: 'Show' }).getByRole('button', { name: 'Yotpo' }).click();
    await expect(plans.locator('.dip__side--b')).toBeVisible();
    await expect(plans.locator('.dip__side--a')).toBeHidden();
  });

  test('the title names the pair, and both are in the JSON-LD', async ({ page }) => {
    await prepare(page);
    await page.goto('/compare/judgeme-vs-yotpo');
    await expect(page).toHaveTitle(/^Judge\.me vs Yotpo Reviews: price, ratings and real stores/);
    const ld: { '@type': string; itemListElement?: { name: string }[] }[] = JSON.parse(
      (await page.locator('script[type="application/ld+json"]').textContent())!,
    )['@graph'];
    const list = ld.find((x) => x['@type'] === 'ItemList');
    expect(list?.itemListElement?.map((i) => i.name)).toEqual([
      expect.stringContaining('Judge.me'),
      expect.stringContaining('Yotpo'),
    ]);
    expect(ld.map((x) => x['@type'])).toContain('BreadcrumbList');
  });
});

test.describe('alternatives', () => {
  test('starts with picks per reason, then the closest options', async ({ page }) => {
    await prepare(page);
    await page.goto('/alternatives/klaviyo');
    await expect(page.locator('h1')).toHaveText('Klaviyo alternatives');
    const why = page.getByRole('region', { name: 'Pick by reason' });
    await expect(why.getByRole('heading', { name: 'To pay less' })).toBeVisible();
    if (!isPhone(page))
      await expect(why).toContainText('Klaviyo starts at $15 a month after its free plan.');
    // Every reason names a pick on the first screen.
    const picks = why.locator('.why__pick');
    expect(await picks.count()).toBeGreaterThanOrEqual(2);
    const last = await picks.last().boundingBox();
    expect(last!.y + last!.height).toBeLessThan(page.viewportSize()!.height);
    // The closest group holds only apps filed under the same App Store category.
    const closest = page.locator('#options .alt__name');
    await expect(closest.filter({ hasText: 'Attentive' })).toBeVisible();
    await expect(closest.filter({ hasText: 'Mailchimp' })).toBeVisible();
    await expect(closest.filter({ hasText: 'Alia' })).toHaveCount(0);
    await expect(page.locator('#related .alt__name').filter({ hasText: 'Alia' })).toBeVisible();
    await expect(page.getByText('not a judgment of quality')).toBeVisible();
  });

  test('says when the original has no free plan', async ({ page }) => {
    await prepare(page);
    await page.goto('/alternatives/recharge');
    const why = page.getByRole('region', { name: 'Pick by reason' });
    if (!isPhone(page)) await expect(why).toContainText('Recharge has no free plan.');
    await expect(why.locator('[data-reason="free"] .why__pick')).toContainText('Appstle');
    await expect(why.getByRole('link', { name: /Appstle/ }).first()).toBeVisible();
  });

  test('"Compare" only links curated pairs; others link the app page', async ({
    page,
    request,
  }) => {
    await prepare(page);
    await page.goto('/alternatives/klaviyo');
    // AfterShip Email is an alternative, but it has no comparison page with Klaviyo.
    await expect(page.locator('a[href="/compare/automizely-messages-vs-klaviyo"]')).toHaveCount(0);
    const row = (name: string) =>
      page.locator('.alt', { has: page.locator('.alt__name', { hasText: name }) });
    await expect(row('AfterShip Email').locator('.alt__go')).toHaveAttribute(
      'href',
      '/apps/automizely-messages',
    );
    await expect(row('Attentive').locator('.alt__go')).toHaveText('Compare with Klaviyo');
    const hrefs = await page
      .locator('main a[href^="/compare/"]')
      .evaluateAll((els) => [...new Set(els.map((el) => el.getAttribute('href')!))]);
    expect(hrefs.length).toBeGreaterThan(0);
    for (const href of hrefs) {
      const res = await request.get(href, { maxRedirects: 0 });
      expect(res.status(), href).toBe(200);
    }
  });

  test('an unknown slug is a 404', async ({ page }) => {
    await expectHealthyPage(page, '/alternatives/not-an-app-or-theme', { status: 404 });
  });

  test('the index filters by kind', async ({ page }) => {
    await prepare(page);
    await page.goto('/alternatives?kind=theme');
    await expect(page.locator('#alti-themes')).toBeVisible();
    await expect(page.locator('#alti-apps')).toHaveCount(0);
  });

  test('a full name goes straight to its page, part of one lists the matches', async ({ page }) => {
    await prepare(page);
    await page.goto('/alternatives');
    await page.getByLabel('App or theme').fill('Klaviyo');
    await page.getByRole('button', { name: 'Find alternatives' }).click();
    await expect(page).toHaveURL(/\/alternatives\/klaviyo$/);
    await page.goto('/alternatives?q=klav');
    await expect(page.locator('main a[href="/alternatives/klaviyo"]')).toBeVisible();
    await expect(page.locator('main a[href="/alternatives/judgeme"]')).toHaveCount(0);
    await expect(page.locator('main a[href="/alternatives/dawn"]')).toHaveCount(0);
  });
});
