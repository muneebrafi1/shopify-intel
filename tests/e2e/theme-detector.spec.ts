import { expect, test, type Page } from '@playwright/test';
import { expectHealthyPage, expectNoHorizontalOverflow, prepare } from './helpers';

/**
 * /theme-detector at 390px and 1440px. Known stores answer from the local data. Live checks use
 * the made-up *.detector-demo.com stores that `astro dev` serves (src/server/detect/dev-stores.ts);
 * against a built Worker they do not exist, so those tests skip themselves.
 */

const DEMO = (name: string) => `/theme-detector?url=${name}.detector-demo.com`;

async function openDemo(page: Page, name: string) {
  const probe = await page.request.get(DEMO('dawn'));
  test.skip(!(await probe.text()).includes(' runs Dawn'), 'demo stores need the dev server');
  await prepare(page);
  return page.goto(DEMO(name));
}

test.describe('the page without a question', () => {
  test('is healthy, indexable and says what it does', async ({ page }) => {
    await expectHealthyPage(page, '/theme-detector');
    await expect(page.locator('h1')).not.toContainText(/shopify/i);
    await expect(page).toHaveTitle(/^Shopify theme detector: see any store’s theme and apps/);
    await expect(page.locator('meta[name="robots"][content*="noindex"]')).toHaveCount(0);
    const form = page.locator('form[data-store-check]').first();
    await expect(form).toHaveAttribute('action', '/theme-detector');
    await expect(form).toHaveAttribute('method', 'get');
    await expect(page.getByLabel('Store address')).toBeInViewport();
    await expect(page.getByRole('button', { name: 'Check this store' })).toBeInViewport();
  });

  test('leaves room between its blocks', async ({ page }) => {
    await prepare(page);
    await page.goto('/theme-detector');
    const blocks = page.locator('main .container.block');
    await expect(blocks).toHaveCount(4);
    for (const block of await blocks.all()) {
      const gap = await block.evaluate(
        (el) =>
          el.getBoundingClientRect().top -
          (el.previousElementSibling?.getBoundingClientRect().bottom ?? 0),
      );
      expect(gap).toBeGreaterThanOrEqual(48);
    }
  });

  test('has the stores, themes, steps and questions it promises', async ({ page }) => {
    await prepare(page);
    await page.goto('/theme-detector');
    const stores = page.locator('.try__item');
    expect(await stores.count()).toBeGreaterThanOrEqual(4);
    await expect(stores.first().locator('.tag')).toContainText('Theme');
    await expect(page.locator('.seen tbody tr')).toHaveCount(10);
    await expect(page.locator('#by-hand li')).toHaveCount(4);
    expect(await page.locator('.faq__item').count()).toBeGreaterThanOrEqual(6);
    const ld = JSON.parse(
      (await page.locator('script[type="application/ld+json"]').textContent())!,
    ) as { '@graph': { '@type': string }[] };
    expect(ld['@graph'].map((x) => x['@type'])).toEqual(
      expect.arrayContaining(['WebApplication', 'FAQPage']),
    );
  });

  test('works without JavaScript', async ({ browser, baseURL }) => {
    const context = await browser.newContext({ javaScriptEnabled: false, baseURL });
    const page = await context.newPage();
    await page.goto('/theme-detector');
    await page.locator('input[name="url"]').first().fill('https://www.patou.com/products/x');
    await page.getByRole('button', { name: 'Check this store' }).click();
    await expect(page).toHaveURL(/\/theme-detector\?url=https/);
    await expect(page.locator('h1')).toHaveText('Patou runs Dawn');
    await context.close();
  });
});

test.describe('a store we know', () => {
  test('answers at once, with tags, apps by job, other stores and next steps', async ({ page }) => {
    await expectHealthyPage(page, '/theme-detector?url=patou.com');
    await expect(page.locator('h1')).toHaveText('Patou runs Dawn');
    await expect(page.locator('h1')).toBeInViewport();
    await expect(page.locator('.answer__tags .tag').first()).toContainText('Dawn');
    await expect(page.locator('.answer__tags a').first()).toHaveAttribute('href', '/themes/dawn');
    await expect(page.locator('.answer__date')).toContainText(/last checked it, on \d+ \w+ \d{4}/);
    await expect(page.locator('#apps .app__name', { hasText: 'Klaviyo' })).toHaveAttribute(
      'href',
      '/apps/klaviyo',
    );
    await expect(page.locator('#apps .app__price').first()).toContainText(/Free|From \$|No price/);
    await expect(page.locator('.answer a[href="/stores/patou.com"]').first()).toBeVisible();
    await expect(page.locator('.next a[href="/themes/dawn"]')).toBeVisible();
    await expect(page.locator('.next a[href^="/compare/"]')).toBeVisible();
    await expect(page.locator('.next a[href="/theme-finder"]')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Check again now' })).toBeVisible();
  });

  test('keeps answers out of search engines, under one canonical address', async ({ page }) => {
    await prepare(page);
    const res = await page.goto('/theme-detector?url=patou.com');
    expect(res?.headers()['x-robots-tag']).toContain('noindex');
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      'href',
      /\/theme-detector$/,
    );
  });
});

test.describe('addresses that cannot be checked', () => {
  const cases: Array<[string, RegExp]> = [
    ['gymshark', /name, not an address/],
    ['127.0.0.1', /not a public website/],
    ['http://2130706433/', /not a public website/],
    ['localhost:4321', /port number|not a public website/],
    ['https://brand.com:8080', /port number/],
    ['ftp://brand.com', /only check web addresses/],
    ['', /Enter a store address first/],
    ['<script>alert(1)</script>', /could not read that/],
  ];
  for (const [typed, title] of cases) {
    test(`"${typed}" gets its own message`, async ({ page }) => {
      await expectHealthyPage(page, `/theme-detector?url=${encodeURIComponent(typed)}`);
      await expect(page.locator('h1')).toHaveText(title);
      await expect(page.getByLabel('Check another store')).toHaveValue(typed);
      await expect(page.getByLabel('Check another store')).toHaveAttribute('aria-invalid', 'true');
    });
  }

  test('a name we know leads to its store', async ({ page }) => {
    await prepare(page);
    await page.goto('/theme-detector?url=patou');
    await page.locator('.problem__matches a', { hasText: 'Patou' }).click();
    await expect(page).toHaveURL(/url=patou\.com/);
    await expect(page.locator('h1')).toContainText('Patou');
  });
});

test.describe('live checks', () => {
  test('a new store: the answer, the lines it came from, nothing cached', async ({ page }) => {
    const res = await openDemo(page, 'dawn');
    expect(res?.headers()['cache-control']).toContain('no-store');
    await expectNoHorizontalOverflow(page);
    await expect(page.locator('.answer__tags')).toContainText('Dawn 15.2.0');
    await expect(page.locator('.printed')).toContainText('theme_store_id');
    await expect(page.locator('#apps')).toContainText('Klaviyo');
    await expect(page.getByRole('button', { name: 'Check again now' })).toHaveCount(0);
  });

  test('a renamed copy is named by its real theme, never by its working title', async ({
    page,
  }) => {
    await openDemo(page, 'renamed');
    await expect(page.locator('h1')).toContainText('runs Prestige');
    await expect(page.locator('main')).toContainText('gave its copy another name');
    expect(await page.content()).not.toContain('BFCM');
  });

  for (const [name, title, text] of [
    ['custom', /runs a custom theme/, /agency or the store’s own team/],
    ['hydrogen', /does not show a theme/, /built with Hydrogen/],
    ['password', /runs Dawn/, /behind a password page/],
    ['woo', /no theme to find/, /belong to WooCommerce/],
    ['robots', /asks tools like ours to stay out/, /robots\.txt/],
    ['private', /sent us somewhere we do not go/, /not an ordinary public website/],
    ['challenge', /turned our visit away/, /do not try to get around/],
    ['down', /could not reach/, /misspelled/],
  ] as const) {
    test(`${name}: says what happened`, async ({ page }) => {
      await openDemo(page, name);
      await expect(page.locator('h1')).toHaveText(title);
      await expect(page.locator('main')).toContainText(text);
      await expectNoHorizontalOverflow(page);
    });
  }

  test('the form says it is working while the store is opened', async ({ page }) => {
    await prepare(page);
    await page.goto('/theme-detector');
    // Hold the navigation, so the page in between can be looked at.
    await page.evaluate(() => window.addEventListener('submit', (e) => e.preventDefault()));
    await page.getByLabel('Store address').fill('https://www.dawn.detector-demo.com/products/x');
    await page.keyboard.press('Enter');
    const form = page.locator('form[data-store-check]').first();
    await expect(form).toHaveAttribute('aria-busy', 'true');
    await expect(form.getByRole('status')).toHaveText(
      'Opening dawn.detector-demo.com. This can take up to eight seconds.',
    );
    await expect(form.locator('button[type="submit"]')).toHaveText('Checking');
    await expectNoHorizontalOverflow(page);
  });
});
