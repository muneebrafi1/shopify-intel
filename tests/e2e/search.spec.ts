import { expect, test } from '@playwright/test';
import { expectHealthyPage, prepare } from './helpers';

/** Full search results page (/search?q=&type=). Runs at 390px and 1440px. */

const ROUTES = [
  '/search',
  '/search?q=judge',
  '/search?q=pre',
  '/search?q=re',
  '/search?q=re&type=app',
  '/search?q=pre&type=bogus',
  '/search?q=youngla',
  '/search?q=zzzzzz',
  '/search?q=jewellery',
  '/search?q=judge.me+vs+loox',
  '/search?q=best+theme',
  '/search?q=not-a-store-we-know.com',
  '/search?q=%22%3Cb%3E',
];

test.describe('search pages are healthy', () => {
  for (const path of ROUTES) {
    test(path, async ({ page }) => {
      await expectHealthyPage(page, path);
    });
  }
});

test.describe('search results', () => {
  test('/search?q=judge lists Judge.me in the apps group', async ({ page }) => {
    await prepare(page);
    await page.goto('/search?q=judge');
    await expect(page.locator('h1')).toContainText('Results for “judge”');
    // The query stays in the large field.
    await expect(page.locator('#search-q')).toHaveValue('judge');
    const apps = page.locator('#results-app');
    await expect(apps).toBeVisible();
    const link = apps.getByRole('link', { name: /Judge\.me/ }).first();
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute('href', '/apps/judgeme');
    // The matched word start is marked.
    await expect(link.locator('mark')).toHaveText(/judge/i);
  });

  test('tabs by result type carry counts and filter the list', async ({ page }) => {
    await prepare(page);
    await page.goto('/search?q=re');
    const tabs = page.getByRole('navigation', { name: 'Result types' });
    const all = tabs.getByRole('link', { name: /^All/ });
    await expect(all).toHaveAttribute('aria-current', 'page');
    await expect(all.locator('.tabs__count')).toHaveText(/^\d+\+?$/);
    const appsTab = tabs.getByRole('link', { name: /^Apps/ });
    await expect(appsTab.locator('.tabs__count')).toHaveText('20+');

    // "All" shows the first rows of each kind, with a way to see the rest.
    const appRows = page.locator('#results-app .hit');
    await expect(appRows).toHaveCount(6);
    await expect(page.locator('#results-app .rgroup__all')).toHaveAttribute(
      'href',
      '/search?q=re&type=app',
    );
    expect(await page.locator('.rgroup').count()).toBeGreaterThan(1);

    await appsTab.click();
    await page.waitForURL(/\/search\?q=re&type=app$/);
    await expect(
      page.getByRole('navigation', { name: 'Result types' }).getByRole('link', { name: /^Apps/ }),
    ).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('.rgroup')).toHaveCount(1);
    await expect(page.locator('#results-app .hit')).toHaveCount(20);
    await expect(page.locator('#results-app .rgroup__foot')).toContainText('first 20');
  });

  test('an unknown type falls back to every kind', async ({ page }) => {
    await prepare(page);
    await page.goto('/search?q=pre&type=bogus');
    await expect(
      page.getByRole('navigation', { name: 'Result types' }).getByRole('link', { name: /^All/ }),
    ).toHaveAttribute('aria-current', 'page');
    expect(await page.locator('.rgroup').count()).toBeGreaterThan(1);
  });

  test('result rows have a picture and a plain subtitle', async ({ page }) => {
    await prepare(page);
    await page.goto('/search?q=pre');
    const row = page.locator('#results-theme .hit__link').first();
    await expect(row.locator('.hit__media img')).toHaveAttribute('alt', '');
    await expect(row.locator('.hit__sub')).toHaveText(/^by .+/);
    const subtitles = await page.locator('.hit__sub').allTextContents();
    expect(subtitles.filter((t) => t.includes(' · '))).toEqual([]);
    const box = await row.boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(44);
  });

  test('an exact match opens the page, large', async ({ page }) => {
    await prepare(page);
    for (const q of ['YoungLA', 'https://www.youngla.com/collections/all']) {
      await page.goto(`/search?q=${encodeURIComponent(q)}`);
      const best = page.locator('.best');
      await expect(best.getByRole('heading', { name: 'YoungLA' })).toBeVisible();
      await expect(best.getByRole('link', { name: 'YoungLA', exact: true })).toHaveAttribute(
        'href',
        '/stores/youngla.com',
      );
      // It is not listed a second time below.
      await expect(page.locator('#results-store a[href="/stores/youngla.com"]')).toHaveCount(0);
    }
  });

  test('an address we do not know leads to the theme detector', async ({ page }) => {
    await prepare(page);
    await page.goto('/search?q=https://www.not-a-store-we-know.com/products/x');
    await expect(
      page.getByRole('heading', { name: 'not-a-store-we-know.com is not in our library' }),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: 'Check not-a-store-we-know.com' })).toHaveAttribute(
      'href',
      '/theme-detector?url=not-a-store-we-know.com',
    );
    // An app whose name looks like an address is an app.
    await page.goto('/search?q=judge.me');
    await expect(page.locator('#results-app')).toBeVisible();
  });

  test('an industry, a comparison and a tool come first when the query asks for them', async ({
    page,
  }) => {
    await prepare(page);
    const first = page.locator('.rgroup').first();
    await page.goto('/search?q=jewellery');
    await expect(first.getByRole('link', { name: /^Jewelry/ })).toHaveAttribute(
      'href',
      '/stores/category/jewelry',
    );
    await expect(page.locator('#results-store .hit').first()).toBeVisible();
    await page.goto('/search?q=judge.me+vs+loox');
    await expect(first.getByRole('link', { name: /Judge\.me vs Loox/ })).toHaveAttribute(
      'href',
      '/compare/judgeme-vs-loox',
    );
    await page.goto('/search?q=best+theme');
    await expect(page.locator('.srch__tools--found a').first()).toHaveAttribute(
      'href',
      '/theme-finder',
    );
    await expect(page.locator('#results-guide .hit').first()).toBeVisible();
  });

  test('the search dialog gives the same answers', async ({ page }) => {
    await prepare(page);
    await page.goto('/search');
    await page.locator('#search-q').blur();
    const dialog = page.locator('dialog[data-palette]');
    const answers = {
      jewellery: '/stores/category/jewelry',
      'klaviyo vs omnisend': '/compare/klaviyo-vs-omnisend',
      'what theme': '/theme-detector',
    };
    await page.keyboard.press('Control+k');
    for (const [q, href] of Object.entries(answers)) {
      await dialog.locator('[data-palette-input]').fill(q);
      await expect(dialog.locator('[data-palette-count]')).toContainText(/\d+ results?/);
      await expect(dialog.getByRole('option').first()).toHaveAttribute('href', href);
      await expect(dialog.getByRole('option').first()).toHaveAttribute('aria-selected', 'true');
    }
  });

  test('the search dialog remembers the pages you opened, and guesses an address', async ({
    page,
  }) => {
    await prepare(page);
    await page.goto('/stores/youngla.com');
    await page.goto('/themes/dawn');
    await page.goto('/search');
    await page.locator('#search-q').blur();
    await page.keyboard.press('Control+k');
    const dialog = page.locator('dialog[data-palette]');
    const last = dialog.getByRole('group', { name: 'Last opened' });
    await expect(last.getByRole('option')).toHaveText([/Dawn/, /YoungLA/]);
    await dialog.locator('[data-palette-input]').fill('Zzqx theme');
    const guess = dialog.getByRole('option').first();
    await expect(guess).toContainText('Check zzqx.com');
    await expect(guess).toHaveAttribute('href', '/theme-detector?url=zzqx.com');
    await dialog.locator('[data-palette-input]').fill('');
    await dialog.getByRole('button', { name: 'Clear last opened' }).click();
    await expect(last).toHaveCount(0);
  });

  test('queries are noindex with a clean canonical', async ({ page }) => {
    await prepare(page);
    await page.goto('/search?q=judge');
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /\/search$/);
  });

  test('no results says what to do next', async ({ page }) => {
    await prepare(page);
    await page.goto('/search?q=zzzzzz');
    const empty = page.locator('.empty');
    await expect(empty).toContainText('Nothing matches “zzzzzz”');
    await expect(empty.getByRole('link', { name: 'Check zzzzzz.com' })).toHaveAttribute(
      'href',
      '/theme-detector?url=zzzzzz.com',
    );
    await expect(page.locator('#results-store .hit').first()).toBeVisible();
    // No tabs when there is nothing to filter.
    await expect(page.getByRole('navigation', { name: 'Result types' })).toHaveCount(0);
  });

  test('before typing: tools, app jobs and popular picks', async ({ page }) => {
    await prepare(page);
    await page.goto('/search');
    const tools = page.getByRole('list', { name: 'Tools' });
    for (const href of ['/theme-detector', '/theme-finder', '/compare'])
      await expect(tools.locator(`a[href="${href}"]`)).toBeVisible();
    await expect(page.locator('.srch__jobs a[href="/apps/categories/reviews"]')).toBeVisible();
    await expect(page.locator('#results-theme')).toContainText('Prestige');
    await expect(page.locator('#results-store .hit').first()).toBeVisible();
  });

  test('the form searches without JS and keeps the selected tab', async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await prepare(page);
    await page.goto('/search');
    await page.locator('#search-q').fill('loox');
    await page.locator('#search-q').press('Enter');
    await page.waitForURL(/\/search\?q=loox$/);
    await expect(page.locator('#results-app')).toContainText('Loox');

    await page.goto('/search?q=re&type=app');
    await page.locator('#search-q').fill('loox');
    await page.locator('#search-q').press('Enter');
    await page.waitForURL(/\/search\?q=loox&type=app$/);
    await expect(page.locator('#results-app')).toContainText('Loox');
    await context.close();
  });
});
