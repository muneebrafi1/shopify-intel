import { expect, test, type Page } from '@playwright/test';
import { expectHealthyPage, prepare } from './helpers';

/**
 * /stack-planner: the apps stores like yours run, with a monthly total that follows every choice.
 * The plan lives in the address and works as a plain form too. Runs at 390px and 1440px.
 */
const ROUTES = [
  '/stack-planner',
  '/stack-planner?for=beauty',
  '/stack-planner?for=pets&apps=klaviyo.2000,judgeme&theme=prestige',
  '/stack-planner?store=ranavat.com',
  // An app that is not among the most used, one that does not exist, and nothing at all.
  '/stack-planner?apps=opinew-reviews,not-an-app',
  '/stack-planner?apps=',
  '/stack-planner?for=nope&store=nope.example&theme=nope',
];

const job = (page: Page, slug: string) => page.locator(`[data-job="${slug}"]`);
const tick = (page: Page, slug: string) => job(page, slug).locator('input[name="on"]');
const total = (page: Page) => page.locator('#total [data-t="monthly"]');
/** A known plan (and one app that does not exist), so no test depends on what is most used today. */
const PLAN = '/stack-planner?for=beauty&apps=klaviyo,gorgias-none,judgeme';

test.describe('stack planner is healthy', () => {
  for (const path of ROUTES) {
    test(path, async ({ page }) => {
      await expectHealthyPage(page, path);
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
        'href',
        /\/stack-planner$/,
      );
      await expect(page.locator('meta[name="robots"][content*="noindex"]')).toHaveCount(
        path.includes('?') ? 1 : 0,
      );
      await expect(page.locator('h1')).not.toContainText('Shopify');
      await expect(total(page)).toHaveText(/^\$[\d,]+$/);
    });
  }
});

test('opens with an answer: jobs ticked, an app and a price for each', async ({ page }) => {
  await prepare(page);
  await page.goto('/stack-planner');
  const ticked = page.locator('[data-job]:has(input[name="on"]:checked)');
  const n = await ticked.count();
  expect(n).toBeGreaterThanOrEqual(4);
  for (const row of await ticked.all()) {
    await expect(row.locator('.job__share')).toContainText('%');
    await expect(row.locator('[data-name]')).toHaveAttribute('href', /^\/apps\//);
    await expect(row.locator('[data-sum]')).toHaveText(
      /^(\$[\d.,]+|Free to install|Price not listed)$/,
    );
  }
  await expect(page.locator('#total')).toContainText(`${n} apps`);
  await expect(page.locator('[data-planner-sells] a')).toHaveCount(15);
  // The questions on the page are the ones in the structured data.
  const ld = await page.locator('script[type="application/ld+json"]').first().textContent();
  const graph = (
    JSON.parse(ld!) as { '@graph': { '@type': string; mainEntity?: { name: string }[] }[] }
  )['@graph'];
  expect(graph.some((node) => node['@type'] === 'WebApplication')).toBe(true);
  const asked = graph.find((node) => node['@type'] === 'FAQPage')!.mainEntity!.map((q) => q.name);
  await expect(page.locator('.qa__q')).toHaveText(asked);
});

test('ticking, swapping and changing a plan moves the total and the address', async ({ page }) => {
  await prepare(page);
  await page.goto(PLAN);
  await expect(total(page)).toHaveText('$0');

  const reviews = job(page, 'reviews');
  await reviews.locator('summary').click();
  await reviews.locator('.opt__pick', { hasText: 'Okendo' }).click();
  await expect(reviews.locator('[data-name]')).toHaveText('Okendo');
  await expect(reviews.locator('[data-name]')).toHaveAttribute('href', '/apps/okendo-reviews');
  const select = reviews.locator('select');
  const paid = await select.locator('option').nth(1).getAttribute('value');
  await select.selectOption(paid!);
  const price = `$${Number(paid) / 100}`;
  await expect(reviews.locator('[data-sum]')).toHaveText(price);
  await expect(total(page)).toHaveText(price);
  expect(new URL(page.url()).searchParams.get('apps')).toBe(`klaviyo,okendo-reviews.${paid}`);

  // The page the address opens is the page we left.
  await page.reload();
  await expect(total(page)).toHaveText(price);
  await expect(reviews.locator('[data-name]')).toHaveText('Okendo');
  await expect(tick(page, 'email-and-sms')).toBeChecked();

  await tick(page, 'reviews').uncheck();
  await expect(total(page)).toHaveText('$0');
  await expect(reviews.locator('.job__off')).toBeVisible();
  await expect(page.locator('#total')).toContainText('1 app');
});

test('a theme counts once, in the first year', async ({ page }) => {
  await prepare(page);
  await page.goto(PLAN);
  const year = page.locator('#total [data-t="year"]');
  await expect(year).toHaveText('$0');
  await page.locator('#plan-theme').selectOption('prestige');
  await expect(year).toHaveText('$400');
  await expect(total(page)).toHaveText('$0');
  expect(page.url()).toContain('theme=prestige');
});

test('lowest price never costs more, and most used goes back', async ({ page }) => {
  await prepare(page);
  await page.goto('/stack-planner?for=beauty');
  const cents = async () => Number((await total(page).textContent())!.replace(/\D/g, ''));
  const before = await cents();
  const low = page.getByRole('button', { name: /^Lowest price/ });
  await low.click();
  await expect(low).toHaveAttribute('aria-pressed', 'true');
  expect(await cents()).toBeLessThanOrEqual(before);
  await page.getByRole('button', { name: /^Most used/ }).click();
  expect(await cents()).toBe(before);
});

test('the plan can be copied as a link and as text', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await prepare(page);
  await page.goto(PLAN);
  const clip = () => page.evaluate(() => navigator.clipboard.readText());
  const side = page.locator('#total');
  await side.getByRole('button', { name: 'Copy link' }).click();
  await expect(side.getByRole('button', { name: 'Copied' })).toBeVisible();
  expect(await clip()).toMatch(/\/stack-planner\?for=beauty&apps=klaviyo,judgeme$/);
  await side.getByRole('button', { name: 'Copy as text' }).click();
  await expect.poll(clip).toContain('Reviews: Judge.me, free plan, ');
  expect(await clip()).toContain('/apps/klaviyo');
});

test('starts from what a store runs', async ({ page }) => {
  await prepare(page);
  await page.goto('/stack-planner?store=ranavat.com');
  await expect(
    page.getByRole('heading', { level: 2, name: /^What .+ runs, with prices$/ }),
  ).toBeVisible();
  await expect(tick(page, 'email-and-sms')).toBeChecked();
  await expect(page.locator('[data-planner-sells] a[aria-current="true"]')).toHaveText('Beauty');
});

test('works without JavaScript as a form', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await prepare(page);
  await page.goto(PLAN);
  await tick(page, 'reviews').uncheck();
  await tick(page, 'chat-and-support').check();
  await page.locator('#plan-theme').selectOption('prestige');
  await page.locator('#total').getByRole('button', { name: 'Update the total' }).click();
  await page.waitForURL(/apps=klaviyo,[a-z0-9-]+&theme=prestige$/, {
    waitUntil: 'domcontentloaded',
  });
  await expect(tick(page, 'reviews')).not.toBeChecked();
  await expect(tick(page, 'chat-and-support')).toBeChecked();
  await expect(page.getByRole('button', { name: /^Copy/ })).toHaveCount(0);
  await context.close();
});

test('on a phone the total stays above the bottom navigation', async ({ page }) => {
  await prepare(page);
  await page.goto('/stack-planner');
  const bar = page.locator('.bar');
  if (page.viewportSize()!.width >= 1024) {
    await expect(bar).toBeHidden();
    await page.evaluate(() => window.scrollTo(0, 700));
    await expect(total(page)).toBeInViewport();
    return;
  }
  for (const y of [0, 600]) {
    await page.evaluate((to) => window.scrollTo(0, to), y);
    const [a, b] = [await bar.boundingBox(), await page.locator('.bnav').boundingBox()];
    expect(Math.round(a!.y + a!.height)).toBe(Math.round(b!.y));
  }
  // At the end of the list the summary takes over: the total is never on the screen twice.
  await page.locator('#total').scrollIntoViewIfNeeded();
  const covered = await page.evaluate(() => {
    const el = document.querySelector('.bar__total')!;
    const r = el.getBoundingClientRect();
    if (r.bottom < 0 || r.top > innerHeight) return true;
    return !el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
  });
  expect(covered).toBe(true);
});
