import { expect, test, type Page } from '@playwright/test';
import { expectHealthyPage, expectNoHorizontalOverflow, prepare } from './helpers';

/**
 * /stores (industries, the stores as a wall or a table, filters, search, paging, old ?scope= links),
 * /stores/category (industries side by side), /stores/category/<industry> (what one kind of store
 * runs) and /stores/<domain> (the answer, what it costs, the page viewer, the app list, similar
 * stores, 404s). Runs at 390px and 1440px (playwright.config.ts).
 *
 * Expected numbers come from the API, so the tests hold for any seed and with drawn layouts or
 * real captures.
 */

const api = async <T>(page: Page, path: string): Promise<{ data: T; meta: Meta }> =>
  (await page.request.get(`/api/v1${path}`)).json();
interface Meta {
  pagination?: { total: number };
}
interface ApiSection {
  id: number;
  type: { name: string };
  app: { short_name: string } | null;
}
interface ApiShot {
  is_placeholder: boolean;
  sections: ApiSection[];
}
interface ApiStore {
  store: {
    theme: { theme: { name: string; href: string } | null };
    category: { href: string } | null;
    app_count: number;
  };
  apps: { total: number; groups: Array<{ apps: Array<{ href: string; short_name: string }> }> };
  pages: Array<{
    page_type: { slug: string };
    screenshots: { desktop: ApiShot | null; mobile: ApiShot | null };
  }>;
}
interface ApiInsights {
  sample: { stores: number };
  themes: { items: Array<{ theme: { name: string; href: string }; stores: number }> };
  jobs: Array<{ apps: Array<{ app: { short_name: string }; stores: number }> }>;
  industries: Array<{ slug: string; href: string; stores: number }>;
}
/** How many stores the API finds for a filter: the number the page has to show. */
const countOf = async (page: Page, query = '') =>
  (await api<unknown>(page, `/stores?limit=1${query}`)).meta.pagination!.total;
const num = (n: number) => n.toLocaleString('en-US');

const total = async (page: Page) => {
  const text = (await page.locator('.fbar__total').first().textContent()) ?? '';
  return Number(text.replace(/[^\d]/g, ''));
};
const rows = (page: Page) => page.locator('[data-store-index] tbody tr');
const cards = (page: Page) => page.locator('.stores__grid .store-card');
const isPhone = (page: Page) => (page.viewportSize()?.width ?? 1440) < 640;

test.describe('stores index', () => {
  for (const path of [
    '/stores',
    '/stores?view=index',
    '/stores?theme=prestige',
    '/stores?category=jewelry&app=klaviyo',
    '/stores?view=index&sort=apps',
    '/stores?q=you',
    '/stores?capture=captured',
  ]) {
    test(`healthy: ${path}`, async ({ page }) => {
      await expectHealthyPage(page, path);
    });
  }

  test('opens with every industry, then the stores, and one count', async ({ page }) => {
    await prepare(page);
    const count = await countOf(page);
    const { industries } = (await api<ApiInsights>(page, '/insights')).data;
    await page.goto('/stores');

    const tiles = page.locator('.stores__inds a');
    await expect(tiles).toHaveCount(industries.length);
    for (const [i, industry] of industries.entries()) {
      await expect(tiles.nth(i)).toHaveAttribute('href', industry.href);
      await expect(tiles.nth(i)).toContainText(`${industry.stores} stores`);
    }
    // They are on the first screen.
    const box = await tiles.first().boundingBox();
    expect(box!.y).toBeLessThan(page.viewportSize()!.height * 0.6);

    await expect(cards(page)).toHaveCount(Math.min(60, count));
    expect(await total(page)).toBe(count);
    await expect(page.locator('.stores__head')).toContainText(`${num(count)} stores`);
    const text = (await page.locator('main').textContent())!;
    expect(text).not.toContain('N°');
    // One set of stores: nothing on the page speaks of another.
    expect(text).not.toMatch(/whole scan|every store we (have )?scanned/i);
  });

  test('the list view is a table of the same stores', async ({ page }) => {
    await prepare(page);
    await page.goto('/stores');
    const first = await cards(page).first().locator('.store-card__title').textContent();
    await page.goto('/stores?view=index');
    await expect(rows(page)).toHaveCount(Math.min(60, await total(page)));
    await expect(rows(page).first().locator('.srow__name')).toHaveText(first!.trim());
    await expect(page.locator('.stores__inds')).toHaveCount(1);
  });

  test('the list is numbered and every name starts at the same place', async ({ page }) => {
    await prepare(page);
    await page.goto('/stores?view=index');
    await expect(rows(page).first().locator('.srow__n')).toHaveText('1');
    await expect(rows(page).nth(59).locator('.srow__n')).toHaveText('60');
    const starts = await rows(page)
      .locator('.srow__name')
      .evaluateAll((els) => [
        ...new Set(els.map((el) => Math.round(el.getBoundingClientRect().x))),
      ]);
    expect(starts).toHaveLength(1);
  });

  test('old links to the whole scan open the same page without it', async ({ page }) => {
    await prepare(page);
    const res = await page.request.get('/stores?scope=all&theme=prestige&p=2', {
      maxRedirects: 0,
    });
    expect(res.status()).toBe(301);
    expect(res.headers()['location']).toBe('/stores?theme=prestige');
    await page.goto('/stores?scope=all');
    await expect(page).toHaveURL(/\/stores$/);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /\/stores$/);
  });

  test('a filter shows as many stores as the API finds, and can be removed', async ({ page }) => {
    await prepare(page);
    const count = await countOf(page, '&theme=prestige');
    await page.goto('/stores?theme=prestige');
    await expect(page.locator('h1')).toHaveText('Stores on Prestige');
    expect(await total(page)).toBe(count);
    await expect(page.locator('.stores__head')).toContainText(`${count} of the stores we picked`);
    await expect(cards(page)).toHaveCount(Math.min(60, count));
    // The active filter is shown as a removable chip that clears it.
    await expect(page.locator('.fbar__active a').first()).toHaveAttribute('href', '/stores');
  });

  test('sorting is in the URL and the default order is not', async ({ page }) => {
    await prepare(page);
    await page.goto('/stores');
    const hrefs = await page
      .locator('.fpill--sort .fpill__menu a')
      .evaluateAll((els) => els.map((el) => el.getAttribute('href')));
    expect(hrefs).toEqual([
      '/stores',
      '/stores?sort=rank',
      '/stores?sort=apps',
      '/stores?sort=recent',
      '/stores?sort=domain',
    ]);
  });

  test('search finds a store by name; one we do not have can be checked live', async ({ page }) => {
    await prepare(page);
    await page.goto('/stores');
    const search = page.locator('.fbar__search input[type="search"]');
    await search.fill('youngla');
    await search.press('Enter');
    await expect(page).toHaveURL(/[?&]q=youngla/);
    await expect(cards(page)).toHaveCount(1);

    await page.goto('/stores?q=no-such-store.com');
    const empty = page.locator('.empty');
    await expect(empty).toContainText('We have no store called “no-such-store.com”');
    await expect(empty.getByRole('link', { name: 'Check no-such-store.com' })).toHaveAttribute(
      'href',
      '/theme-detector?url=no-such-store.com',
    );
    await expect(empty.getByRole('link', { name: 'Clear search' })).toHaveAttribute(
      'href',
      '/stores',
    );
  });

  test('"show more" adds the next stores under these ones', async ({ page }) => {
    await prepare(page);
    await page.goto('/stores');
    const more = page.locator('a[data-grid-more]');
    await expect(more).toHaveAttribute('href', /cursor=.+&p=2/);
    await more.click();
    await expect(cards(page)).toHaveCount(120);
    await expect(page.locator('[data-grid-shown]')).toHaveText('120');
    const hrefs = await cards(page)
      .locator('.stretched-link')
      .evaluateAll((els) => els.map((el) => el.getAttribute('href')));
    expect(new Set(hrefs).size).toBe(120);
    await expect(page).toHaveURL(/\/stores$/);
  });

  test('"show more" adds rows to the table', async ({ page }) => {
    await prepare(page);
    await page.goto('/stores?view=index');
    const more = page.locator('a[data-load-more]');
    await expect(more).toHaveAttribute('href', /view=index.*cursor=.+&p=2/);
    await more.click();
    await expect(rows(page)).toHaveCount(120);
    await expect(rows(page).nth(60).locator('.srow__n')).toHaveText('61');
    await expect(page.locator('[data-range]')).toHaveText('1 to 120');
    const links = await rows(page)
      .locator('.srow__name')
      .evaluateAll((els) => els.map((el) => el.getAttribute('href')));
    expect(new Set(links).size).toBe(120);
  });

  test('the second page also works without JavaScript and is not indexed', async ({ page }) => {
    await prepare(page);
    await page.goto('/stores?view=index');
    const href = await page.locator('a[data-load-more]').getAttribute('href');
    await page.goto(href!);
    await expect(rows(page).first().locator('.srow__n')).toHaveText('61');
    await expect(page.locator('.sindex__first')).toHaveAttribute('href', '/stores?view=index');
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  });

  test('filters change the page in place, and the back button undoes them', async ({ page }) => {
    await prepare(page);
    await page.goto('/stores');
    await page.evaluate(() => ((window as unknown as { kept: boolean }).kept = true));
    const jewelry = 'a[href="/stores?category=jewelry"]';
    if (isPhone(page)) {
      await page.locator('.fbar__mobile').click();
      await page.locator(`.fsheet ${jewelry}`).click();
      await expect(page.locator('.fsheet__show')).toContainText(/Show \d+ stores/);
      await page.locator('.fsheet__show').click();
    } else {
      await page.locator('.fpill summary', { hasText: 'Industry' }).click();
      await page.locator(`.fpill__menu ${jewelry}`).click();
    }
    await expect(page).toHaveURL(/\?category=jewelry$/);
    await expect(page.locator('h1')).toHaveText('Jewelry stores');
    await expect(page).toHaveTitle(/^Jewelry Shopify stores/);
    expect(await total(page)).toBe(await countOf(page, '&category=jewelry'));
    await page.goBack();
    await expect(page.locator('.stores__inds')).toHaveCount(1);
    expect(await page.evaluate(() => (window as unknown as { kept?: boolean }).kept)).toBe(true);
  });

  test('filters name apps shortly and leave out names nobody looks for', async ({ page }) => {
    await prepare(page);
    await page.goto('/stores');
    const options = (group: string) =>
      page
        .locator('.fsheet__group', { has: page.locator('.eyebrow', { hasText: group }) })
        .locator('.chip__label')
        .allTextContents();
    const apps = (await options('App')).map((x) => x.trim());
    expect(apps).toContain('Klaviyo');
    for (const name of apps) expect(name).not.toMatch(/[:|]|Shopify/);
    for (const name of await options('Theme'))
      expect(name).not.toMatch(/template|starter|skeleton|\btheme$/i);
  });

  test('an empty filter result explains itself', async ({ page }) => {
    await prepare(page);
    await page.goto('/stores?theme=prestige&q=zzzz-no-such-store');
    await expect(page.locator('.empty')).toContainText('No store matches');
  });
});

test.describe('industries', () => {
  test('side by side: a row per industry that opens its page', async ({ page }) => {
    await expectHealthyPage(page, '/stores/category');
    const { industries } = (await api<ApiInsights>(page, '/insights')).data;
    const links = page.locator('.itable__ind a');
    await expect(links).toHaveCount(industries.length);
    await expect(links.first()).toHaveAttribute('href', industries[0]!.href);
    await expect(links.first()).toContainText(`${industries[0]!.stores} stores`);
  });

  test('an industry opens with the answer, then themes, apps and every store', async ({ page }) => {
    await expectHealthyPage(page, '/stores/category/jewelry');
    const { data } = await api<ApiInsights>(page, '/insights?category=jewelry');
    const n = data.sample.stores;
    const top = data.themes.items[0]!;
    await expect(page.locator('h1')).toHaveText('The best jewelry stores and what they run on');
    await expect(page.locator('h1')).not.toContainText('Shopify');

    const answer = page.locator('.hub__lead');
    await expect(answer).toContainText(top.theme.name);
    await expect(answer).toContainText(`${top.stores} of ${n}`);
    const tags = page.locator('.hub__tags a');
    await expect(tags.first()).toHaveAttribute('href', top.theme.href);
    expect(await tags.count()).toBeGreaterThan(2);

    // Every theme row says how many stores run it and shows some of them.
    const themes = page.locator('.itheme');
    expect(await themes.count()).toBeGreaterThan(1);
    for (const row of await themes.all()) {
      await expect(row.locator('.itheme__n')).toContainText(`of ${n}`);
      expect(await row.locator('.itheme__store').count()).toBeGreaterThan(0);
    }
    // Shares never stand without their count.
    const app = data.jobs[0]!.apps[0]!;
    const first = page.locator('.iapp').first();
    await expect(first).toContainText(app.app.short_name);
    await expect(first).toContainText(`${app.stores} stores`);

    await expect(page.locator('#stores .store-card')).toHaveCount(Math.min(48, n));
    expect(await page.locator('#more-title ~ *, .inds a').count()).toBeGreaterThan(5);
    // A few of them right under the answer.
    await expect(page.locator('.hub__first .store-card')).toHaveCount(4);
    await expect(page.locator('#questions .qa__q').first()).toHaveText(
      'What Shopify theme do jewelry stores use?',
    );

    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      'href',
      /\/stores\/category\/jewelry$/,
    );
    const ld = (await page.locator('script[type="application/ld+json"]').allTextContents()).join(
      '',
    );
    expect(ld).toContain('"ItemList"');
    expect(ld).toContain('"BreadcrumbList"');
  });

  test('later pages only hold stores and are not indexed', async ({ page }) => {
    await prepare(page);
    await page.goto('/stores/category/apparel');
    const href = await page.locator('a[data-grid-more]').getAttribute('href');
    await expectHealthyPage(page, href!);
    await expect(page.locator('h1')).toContainText('page 2');
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
    await expect(page.locator('#themes')).toHaveCount(0);
    expect(await page.locator('.store-card').count()).toBeGreaterThan(0);
  });

  test('an unknown industry is a 404', async ({ page }) => {
    await expectHealthyPage(page, '/stores/category/no-such-industry', { status: 404 });
  });
});

test.describe('store detail', () => {
  for (const path of [
    '/stores/youngla.com',
    '/stores/youngla.com?page=product&device=mobile',
    '/stores/thesill.com?page=collection',
    '/stores/eatfishwife.com?page=collection&device=mobile',
  ]) {
    test(`healthy: ${path}`, async ({ page }) => {
      await expectHealthyPage(page, path);
    });
  }

  test('the first screen answers which theme and apps it runs', async ({ page }) => {
    await prepare(page);
    const { data } = await api<ApiStore>(page, '/stores/youngla.com');
    const theme = data.store.theme.theme!;
    await page.goto('/stores/youngla.com');
    await expect(page.locator('h1')).toHaveText('YoungLA');
    const answer = page.locator('.sid__answer');
    await expect(answer).toContainText(`runs the ${theme.name} theme`);
    await expect(answer).toContainText(`${data.apps.total} apps`);
    const tags = page.locator('.sid__tags a.stags__link');
    await expect(tags.first()).toHaveAttribute('href', theme.href);
    const known = data.apps.groups.flatMap((g) => g.apps.map((a) => a.href));
    for (const tag of (await tags.all()).slice(1))
      expect(known).toContain(await tag.getAttribute('href'));
    // All of it, and the start of the store's own page, without scrolling.
    const fold = page.viewportSize()!.height;
    expect((await page.locator('.sid__tags').boundingBox())!.y).toBeLessThan(fold);
    expect((await page.locator('.viewer .fp__view:visible').boundingBox())!.y).toBeLessThan(fold);

    await expect(page).toHaveTitle(/What Shopify theme does YoungLA use\?/);
    const visit = page.locator('a.sid__visit');
    await expect(visit).toHaveAttribute('rel', 'noopener');
    await expect(visit).toHaveAttribute('href', /^https:\/\/(www\.)?youngla\.com/);
    await expect(page.locator('a[href="/opt-out?domain=youngla.com"]')).toBeVisible();
    const ld = (await page.locator('script[type="application/ld+json"]').allTextContents()).join(
      '',
    );
    expect(ld).toContain('BreadcrumbList');
    expect(ld).toContain('OnlineStore');
  });

  test('theme, apps, facts and the cost of the same setup', async ({ page }) => {
    await prepare(page);
    await page.goto('/stores/youngla.com');
    await expect(page.locator('#theme h2')).toHaveText('YoungLA runs on Prestige');
    await expect(page.locator('#theme')).toContainText('$400 theme by Maestrooo');
    const { data } = await api<ApiStore>(page, '/stores/youngla.com');
    await expect(page.locator('#apps h2')).toHaveText(
      `The ${data.apps.total} apps we found on YoungLA`,
    );
    const listed = page.locator('#apps .stack__app');
    await expect(listed).toHaveCount(data.apps.groups.flatMap((g) => g.apps).length);
    const aside = page.locator('.store__aside');
    await expect(aside).toContainText('$400 once');
    await expect(aside).toContainText('this is not what YoungLA pays');
    await expect(aside.locator(`a[href="${data.store.category!.href}"]`)).toBeVisible();
    await expect(aside.locator('a[href="/teardowns/youngla"]')).toBeVisible();
  });

  test('what stands out is counted against its own kind of store', async ({ page }) => {
    await prepare(page);
    await page.goto('/stores/youngla.com');
    const { data } = await api<ApiInsights>(page, '/insights?category=apparel');
    const block = page.locator('.so');
    await expect(block.locator('h2')).toContainText('YoungLA');
    const items = block.locator('.so__item');
    expect(await items.count()).toBeGreaterThan(1);
    for (const text of await items.allTextContents())
      expect(text).toMatch(/\d+% of apparel stores/);
    // The bars are the shares in the text.
    const first = items.first();
    const pct = /(\d+)% of/.exec((await first.textContent())!)![1];
    await expect(first.locator('.so__scale > span')).toHaveAttribute('style', `width:${pct}%`);
    expect(data.sample.stores).toBeGreaterThan(30);
  });

  test('questions are answered on the page and in its data', async ({ page }) => {
    await prepare(page);
    await page.goto('/stores/youngla.com');
    const items = page.locator('#questions .qa__item');
    expect(await items.count()).toBeGreaterThanOrEqual(3);
    await expect(items.first()).toContainText('What Shopify theme does YoungLA use?');
    await expect(items.first()).toContainText('YoungLA uses Prestige, a $400 theme');
    const ld = (await page.locator('script[type="application/ld+json"]').allTextContents()).join();
    expect(ld).toContain('"FAQPage"');
    for (const q of await items.locator('.qa__q').allTextContents()) expect(ld).toContain(q);
  });

  test('its bar takes over once the header has scrolled away', async ({ page }) => {
    await prepare(page);
    await page.goto('/stores/youngla.com');
    const bar = page.locator('[data-store-bar]');
    await expect(bar).toBeHidden();
    await page.locator('#apps').evaluate((el) => el.scrollIntoView());
    await expect(bar).toBeVisible();
    await expect(bar).toContainText('YoungLA');
    await expect(bar.locator('.tag').first()).toContainText('Prestige');
    // The title it was asked to show is not under the bar.
    const line = (await bar.boundingBox())!;
    const title = (await page.locator('#apps h2').boundingBox())!;
    expect(title.y).toBeGreaterThanOrEqual(line.y + line.height - 1);
  });

  test('the setup can be copied as text', async ({ page }) => {
    await prepare(page);
    await page.goto('/stores/youngla.com');
    const button = page.locator('[data-copy-text]');
    const text = (await button.getAttribute('data-copy-text'))!;
    expect(text).toContain('YoungLA (youngla.com)');
    expect(text).toMatch(/Theme: Prestige .*\$400/);
    expect(text).toMatch(/\/stores\/youngla\.com$/);
    await button.click();
    await expect(button).toContainText(/Copied as text|Could not copy/);
  });

  test('arrow keys step through the sections and pages change in place', async ({ page }) => {
    test.skip(isPhone(page), 'keys are for computers');
    await prepare(page);
    await page.goto('/stores/youngla.com?device=desktop');
    await page.evaluate(() => ((window as unknown as { kept: boolean }).kept = true));
    await page.locator('#plates').evaluate((el) => el.scrollIntoView());
    const current = page.locator('.viewer .fp__item[aria-current="true"]');
    await expect(current).toHaveCount(1);
    const before = await page.locator('[data-fp-count]').textContent();
    await page.keyboard.press('ArrowRight');
    await expect(page.locator('[data-fp-count]')).not.toHaveText(before!);
    await expect(page).toHaveURL(/#section-\d+$/);

    await page.locator('.viewer__tabs a', { hasText: 'Collection' }).click();
    await expect(page).toHaveURL(/page=collection/);
    await expect(page.locator('.viewer .fp__canvas > img').first()).toHaveAttribute(
      'alt',
      /collection page/,
    );
    await page.goBack();
    await expect(page.locator('.viewer__tabs a[aria-current="page"]')).toContainText('Home');
    expect(await page.evaluate(() => (window as unknown as { kept?: boolean }).kept)).toBe(true);
  });

  test('page tabs and the screen switch change the viewer', async ({ page }) => {
    await prepare(page);
    await page.goto('/stores/youngla.com');
    // Phones get the phone page, wider screens the desktop page.
    const img = page.locator('.viewer .fp__canvas > img[alt]:not([alt=""]):visible');
    await expect(img).toHaveCount(1);
    await expect(img).toHaveAttribute('alt', isPhone(page) ? /home page on mobile/ : /on desktop/);

    await page.locator('.viewer__tabs a', { hasText: 'Product' }).click();
    await expect(page).toHaveURL(/[?&]page=product/);
    await expect(img).toHaveCount(1);
    await expect(img).toHaveAttribute('alt', /product page on/);
    await expect(page.locator('.viewer__tabs a[aria-current="page"]')).toContainText('Product');

    await page.locator('.viewer__device:visible a', { hasText: 'Phone' }).click();
    await expect(page).toHaveURL(/page=product&device=mobile/);
    await expect(img).toHaveCount(1);
    await expect(img).toHaveAttribute('alt', /product page on mobile/);

    await page.locator('.viewer__device:visible a', { hasText: 'Desktop' }).click();
    await expect(page).toHaveURL(/page=product&device=desktop#plates$/);
    await expect(img).toHaveCount(1);
    await expect(img).toHaveAttribute('alt', /product page on desktop/);
    await expectNoHorizontalOverflow(page);
  });

  test('the section list opens the whole page, scrolls to the section and follows', async ({
    page,
  }) => {
    await prepare(page);
    await page.goto('/stores/youngla.com?device=desktop');
    const items = page.locator('.viewer .fp__item');
    const last = items.last();
    const id = await last.getAttribute('data-target');
    await expect(page.locator('[data-fp-unfold]')).toBeVisible();
    await last.click();
    await expect(page.locator('[data-fp-unfold]')).toBeHidden();
    await expect(page.locator(`#section-${id}`)).toBeInViewport();
    await expect(page).toHaveURL(new RegExp(`#section-${id}$`));
    await expect(last).toHaveAttribute('aria-current', 'true');
    // The page is part of the document: nothing in the viewer scrolls up and down by itself.
    const traps = await page.evaluate(
      () =>
        [...document.querySelectorAll<HTMLElement>('.viewer .fp__stage, .viewer .fp__view')].filter(
          (el) => /auto|scroll/.test(getComputedStyle(el).overflowY),
        ).length,
    );
    expect(traps).toBe(0);
  });

  test('a link to a section opens the page there', async ({ page }) => {
    await prepare(page);
    const { data } = await api<ApiStore>(page, '/stores/youngla.com');
    const shot = data.pages.find((p) => p.page_type.slug === 'home')!.screenshots.desktop!;
    const section = shot.sections.at(-1)!;
    // Without a device, on any screen: the page that holds the section is the one shown.
    await page.goto(`/stores/youngla.com#section-${section.id}`);
    await expect(page.locator(`#section-${section.id}`)).toBeInViewport();
    await expect(page.locator(`#section-${section.id} .fp__tag`)).toContainText(section.type.name);
  });

  test('full screen: zoom, step through sections, close with Escape', async ({ page }) => {
    await prepare(page);
    await page.goto('/stores/youngla.com?device=desktop');
    await page.locator('[data-fp-open]').click();
    const dialog = page.locator('dialog.fp-lb');
    await expect(dialog).toBeVisible();
    const shot = page.locator('[data-fp-lb-shot]');
    const fit = (await shot.boundingBox())!.width;
    await page.locator('[data-fp-zoom-in]').click();
    expect((await shot.boundingBox())!.width).toBeGreaterThan(fit * 1.3);
    // Zoomed in, both edges can be reached by scrolling.
    const reach = await page.locator('[data-fp-lb-stage]').evaluate((el) => {
      const s = el.querySelector('[data-fp-lb-shot]')!;
      el.scrollLeft = 0;
      const left = s.getBoundingClientRect().left - el.getBoundingClientRect().left;
      el.scrollLeft = 1e6;
      return [left, el.getBoundingClientRect().right - s.getBoundingClientRect().right];
    });
    expect(reach[0]).toBeGreaterThanOrEqual(0);
    expect(reach[1]).toBeGreaterThanOrEqual(0);
    await page.keyboard.press('0');
    expect((await shot.boundingBox())!.width).toBeCloseTo(fit, 0);

    const name = page.locator('.fp-lb__which');
    const before = await name.textContent();
    await page.locator('[data-fp-next]').click();
    await expect(name).not.toHaveText(before!);
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(page.locator('[data-fp-open]')).toBeFocused();
  });

  test('an app links to its section on the right page', async ({ page }) => {
    await prepare(page);
    await page.goto('/stores/youngla.com');
    const jump = page.locator('.stack__jump').first();
    const href = await jump.getAttribute('href');
    expect(href).toMatch(/^\/stores\/youngla\.com\?(page=\w+&)?device=\w+#section-\d+$/);
    await jump.click();
    await expect(page).toHaveURL(/#section-\d+$/);
    await expect(page.locator(href!.slice(href!.indexOf('#')))).toBeInViewport();
  });

  test('similar stores say why they are similar', async ({ page }) => {
    await prepare(page);
    await page.goto('/stores/youngla.com');
    const metas = await page.locator('#similar .store-card__meta').allTextContents();
    expect(metas.length).toBeGreaterThan(2);
    for (const text of metas) expect(text).toMatch(/Same theme|in common|Also an? .+ store/);
  });

  test('a store we do not list offers to check it live', async ({ page }) => {
    await expectHealthyPage(page, '/stores/no-such-store.example.com', { status: 404 });
    await expect(page.locator('main form[action="/theme-detector"] input[name="url"]')).toHaveValue(
      'no-such-store.example.com',
    );
  });

  test('the cost line near the top leads to the full sum', async ({ page }) => {
    await prepare(page);
    await page.goto('/stores/youngla.com');
    const line = page.locator('.sid__cost a');
    await expect(line).toContainText('$400 once');
    expect((await line.boundingBox())!.y).toBeLessThan(page.viewportSize()!.height);
    await line.click();
    await expect(page.locator('#cost .cost__total')).toBeInViewport();
  });

  test('a theme or price we do not know is never called free', async ({ page }) => {
    await prepare(page);
    await page.goto('/stores/skims.com');
    const cost = page.locator('#cost');
    await expect(cost).toContainText('What it costs to start with the same apps');
    await expect(cost.locator('.cost__rows')).toContainText(/Theme\s*Not known/);
    await expect(cost.locator('.cost__total')).not.toContainText(/theme|nothing/i);
  });

  test('unknown domain is a 404', async ({ page }) => {
    await expectHealthyPage(page, '/stores/not-a-real-store.example', { status: 404 });
  });

  test('non-canonical domain redirects to the store page', async ({ page }) => {
    await prepare(page);
    await page.goto('/stores/WWW.YoungLA.com?page=product');
    await expect(page).toHaveURL(/\/stores\/youngla\.com\?page=product$/);
  });
});
