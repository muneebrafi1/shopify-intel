import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { GALLERY, WINDOW } from '../../src/components/home/picks';
import { expectHealthyPage, expectNoHorizontalOverflow, prepare } from './helpers';

/**
 * Home page (store window with tags, industry picker, gallery, sections, pairs, reading, source)
 * and the global command palette. Runs at 390px and 1440px (playwright.config.ts).
 */

const isWide = (page: Page) => (page.viewportSize()?.width ?? 0) >= 1024;
const loaded = (img: Element) => (img as HTMLImageElement).naturalWidth;

/** The picked stores the page can show: listed, and with a picture. */
async function shown(request: APIRequestContext, picks: { domain: string }[]) {
  const domains = picks.map((p) => p.domain).join(',');
  const res = await request.get(`/api/v1/stores?domains=${domains}&limit=60&facets=false`);
  const { data } = (await res.json()) as {
    data: { items: { preview: unknown; theme: { theme: unknown } }[] };
  };
  return data.items.filter((s) => s.preview);
}

test.describe('home', () => {
  test('is healthy and says what it is, block by block', async ({ page }) => {
    await expectHealthyPage(page, '/');
    const h1 = page.locator('h1');
    await expect(h1).toHaveText('See what the best stores are built with');
    await expect(h1).not.toContainText('Shopify');
    await expect(page.locator('.hero__lead')).toContainText(/[\d,]+ real Shopify stores/);
    const tops: number[] = [];
    for (const id of [
      'hero-title',
      'insp-title',
      'ind-title',
      'gal-title',
      'sec-title',
      'pt-title',
      'dec-title',
      'learn-title',
      'questions-title',
    ]) {
      const el = page.locator(`#${id}`);
      await expect(el).toHaveCount(1);
      tops.push(await el.evaluate((n) => n.getBoundingClientRect().top + window.scrollY));
    }
    expect([...tops].sort((a, b) => a - b)).toEqual(tops);
    // Nothing here sells a plan that is switched off.
    await expect(page.locator('main')).not.toContainText('Get Pro');
  });

  test('the first screen: a box to check any store, and a sharp real capture', async ({ page }) => {
    await prepare(page);
    await page.goto('/');
    const input = page.getByLabel('Which theme and apps does a store use?');
    const button = page.getByRole('button', { name: 'Check this store' });
    for (const el of [input, button]) {
      const box = (await el.boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.y + box.height).toBeLessThan(page.viewportSize()!.height);
    }
    const form = page.locator('form.check');
    await expect(form).toHaveAttribute('action', '/theme-detector');
    await expect(form).toHaveAttribute('method', 'get');
    await expect(input).toHaveAttribute('name', 'url');

    // The one eager image: high priority, never the 480px tile, and wide enough for its box.
    const img = page.locator('.win__pane:not([hidden]) img');
    await expect(img).toHaveAttribute('fetchpriority', 'high');
    await expect(img).toHaveAttribute('loading', 'eager');
    await expect(page.locator('main img[fetchpriority="high"]')).toHaveCount(1);
    await expect.poll(() => img.evaluate(loaded)).toBeGreaterThan(0);
    const { src, natural, shown } = await img.evaluate((el) => {
      const i = el as HTMLImageElement;
      return { src: i.currentSrc, natural: i.naturalWidth, shown: i.clientWidth };
    });
    expect(src).not.toContain('.tile.');
    expect(natural).toBeGreaterThanOrEqual(shown);
  });

  test('the address goes to the detector', async ({ page }) => {
    await prepare(page);
    await page.route('**/theme-detector**', (route) =>
      route.fulfill({ status: 200, contentType: 'text/html', body: '<h1>ok</h1>' }),
    );
    await page.goto('/');
    await page.getByLabel('Which theme and apps does a store use?').fill('gymshark.com');
    await page.keyboard.press('Enter');
    await page.waitForURL(/\/theme-detector\?url=gymshark\.com$/);
  });

  test('the store window switches stores, with that store’s own tags', async ({
    page,
    request,
  }) => {
    await prepare(page);
    await page.goto('/');
    const tabs = page.getByRole('tablist', { name: 'Stores to look at' }).getByRole('tab');
    // A picked store stays out while its theme is unknown: the first tag names it.
    await expect(tabs).toHaveCount(
      (await shown(request, WINDOW)).filter((s) => s.theme.theme).length,
    );
    const panes = page.locator('[data-win-pane]:not([hidden])');
    await expect(panes).toHaveCount(1);
    await expect(tabs.first()).toHaveAttribute('aria-selected', 'true');
    const theme = panes.locator('.tag').first();
    await expect(theme).toContainText('Theme');
    await expect(theme).toHaveAttribute('href', /^\/themes\/[a-z0-9-]+$/);
    await expect(panes.locator('.tag').nth(1)).toHaveAttribute('href', /^\/apps\/[a-z0-9.-]+$/);
    const first = await panes.getAttribute('data-name');

    await tabs.nth(1).click();
    await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true');
    await expect(panes).toHaveCount(1);
    const name = (await panes.getAttribute('data-name'))!;
    expect(name).not.toBe(first);
    await expect(page.locator('[data-win-more]')).toContainText(name);
    await expect(page.locator('[data-win-more]')).toHaveAttribute(
      'href',
      (await panes.getAttribute('data-href'))!,
    );
    await expect.poll(() => panes.locator('img').evaluate(loaded)).toBeGreaterThan(0);

    // Arrow keys move between stores.
    await page.keyboard.press('ArrowRight');
    await expect(tabs.nth(2)).toBeFocused();
    await expect(tabs.nth(2)).toHaveAttribute('aria-selected', 'true');
    await expectNoHorizontalOverflow(page);
    expect(new URL(page.url()).pathname).toBe('/');
  });

  test('picking an industry answers in place, with numbers from the API', async ({
    page,
    request,
  }) => {
    await prepare(page);
    await page.goto('/');
    const links = page.locator('[data-ind-link]');
    const { data: all } = (await (await request.get('/api/v1/insights')).json()) as {
      data: { industries: unknown[] };
    };
    await expect(links).toHaveCount(all.industries.length);
    const link = page.locator('[data-ind-link="food-and-drink"]');
    await expect(link).toHaveAttribute('href', '/stores/category/food-and-drink');
    await link.click();
    const panel = page.locator('[data-industry-panel="food-and-drink"]');
    await expect(panel).toBeVisible();
    await expect(link).toHaveAttribute('aria-current', 'true');
    await expect(page.locator('[data-ind-link][aria-current]')).toHaveCount(1);
    expect(new URL(page.url()).pathname).toBe('/');

    const res = await request.get('/api/v1/insights?category=food-and-drink');
    const { data } = (await res.json()) as {
      data: {
        sample: { stores: number };
        themes: { items: { theme: { name: string }; stores: number }[] };
        jobs: { category: { slug: string }; apps: { share: number; app: { href: string } }[] }[];
      };
    };
    await expect(panel.locator('.ip__finding')).toContainText(/^\d+% of food and drink stores run/);
    await expect(panel.locator('.ip__theme').first()).toContainText(
      `${data.themes.items[0]!.theme.name}`,
    );
    const email = data.jobs.find((j) => j.category.slug === 'email-and-sms')!.apps[0]!;
    const row = panel.locator('.jobs tbody tr').first();
    await expect(row.locator('a')).toHaveAttribute('href', email.app.href);
    await expect(row.locator('.jobs__pct')).toHaveText(`${Math.round(email.share * 100)}%`);
    await expect(
      panel.getByRole('link', { name: `See all ${data.sample.stores} food and drink stores` }),
    ).toHaveAttribute('href', '/stores/category/food-and-drink');
    await expectNoHorizontalOverflow(page);
  });

  test('the industry fragment is not indexable and unknown industries 404', async ({ request }) => {
    const ok = await request.get('/home/industry/pets');
    expect(ok.status()).toBe(200);
    expect(ok.headers()['x-robots-tag']).toContain('noindex');
    expect(await ok.text()).not.toContain('<html');
    expect((await request.get('/home/industry/not-an-industry')).status()).toBe(404);
  });

  test('without JS: every choice is a link to a page with the answer', async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto('/');
    await expect(page.locator('[data-win-pane]:not([hidden])')).toHaveCount(1);
    for (const href of await page
      .locator('[data-win-tab]')
      .evaluateAll((els) => els.map((el) => el.getAttribute('href') ?? '')))
      expect(href).toMatch(/^\/stores\/[a-z0-9.-]+$/);
    for (const href of await page
      .locator('[data-ind-link]')
      .evaluateAll((els) => els.map((el) => el.getAttribute('href') ?? '')))
      expect(href).toMatch(/^\/stores\/category\/[a-z0-9-]+$/);
    await context.close();
  });

  test('gallery, sections, pairs and reading lead to their pages', async ({ page, request }) => {
    await prepare(page);
    await page.goto('/');
    const picked = (await shown(request, GALLERY)).length;
    await expect(page.locator('.gal__shot')).toHaveCount(picked);
    // Phones may leave one out to fill their rows.
    const shots = page.locator('.gal__shot:visible');
    expect(await shots.count()).toBeGreaterThanOrEqual(isWide(page) ? picked : picked - 1);
    for (const el of await shots.all())
      await expect(el).toHaveAttribute('href', /^\/stores\/[a-z0-9.-]+$/);
    expect(await page.locator('.gal__item--desktop').count()).toBeGreaterThan(0);

    const cuts = page.locator('.cut');
    expect(await cuts.count()).toBeGreaterThanOrEqual(3);
    for (const el of await cuts.all()) {
      await expect(el.locator('.cut__shot')).toHaveAttribute('href', /^\/sections\/[a-z-]+$/);
      await expect(el).toContainText(/[\d,]+ examples?/);
    }

    const pairs = page.locator('.dec__q');
    expect(await pairs.count()).toBeGreaterThanOrEqual(4);
    for (const el of await pairs.all()) {
      await expect(el).toHaveText(/^.+ or .+\?$/);
      await expect(el).toHaveAttribute('href', /^\/compare\/[a-z0-9.-]+-vs-[a-z0-9.-]+$/);
    }
    // One fact each, never a blank or a broken number.
    for (const line of await page.locator('.dec__line').allTextContents())
      expect(line).toMatch(/\d/);
    await expect(page.locator('.learn__h a')).toHaveAttribute('href', /^\/teardowns\/[a-z0-9-]+$/);
    await expect(
      page.locator('#questions').getByRole('link', { name: 'Read how we scan and count' }),
    ).toHaveAttribute('href', '/methodology');
    await expect(page.locator('#questions')).toContainText(/\d{1,2} [A-Z][a-z]{2} \d{4}/);
  });

  test('the inspector follows the scroll and lights one section at a time', async ({ page }) => {
    await prepare(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    const root = page.locator('[data-insp].is-live');
    await expect(root).toHaveCount(1);
    const names = root.locator('[data-insp-go]');
    expect(await names.count()).toBeGreaterThanOrEqual(4);
    const lit = root.locator('.insp__box.is-on');
    const at = async (part: number) => {
      await root.evaluate((el, p) => {
        const top = el.getBoundingClientRect().top + scrollY;
        scrollTo({ top: top + (el.clientHeight - innerHeight) * p, behavior: 'instant' });
      }, part);
      await expect(lit).toHaveCount(1);
    };
    const place = () => lit.evaluate((el) => [...el.parentElement!.children].indexOf(el));
    await at(0.05);
    const start = await place();
    await at(0.98);
    await expect.poll(place).toBeGreaterThan(start);
    // The section named in the text is the one that is lit, and its tag is inside the window.
    const on = root.locator('.insp__item.is-on');
    await expect(on).toHaveCount(1);
    const box = (await root.locator('[data-insp-window]').boundingBox())!;
    const tag = (await lit.locator('.tag').boundingBox())!;
    expect(tag.y).toBeGreaterThanOrEqual(box.y - 1);
    expect(tag.y + tag.height).toBeLessThanOrEqual(box.y + box.height + 1);
    if (isWide(page)) {
      await names.nth(2).click();
      await expect(names.nth(2)).toHaveAttribute('aria-current', 'true');
    }
    await expectNoHorizontalOverflow(page);
  });

  test('the price tag starts a plan for the chosen industry', async ({ page }) => {
    await prepare(page);
    await page.goto('/');
    const tag = page.locator('.pt');
    expect(await tag.locator('.pt__line').count()).toBeGreaterThanOrEqual(4);
    await expect(tag).toContainText(/\$\d+ a month/);
    await tag.getByLabel('What do you sell?').selectOption('pets');
    await tag.getByRole('button', { name: 'Plan my apps' }).click();
    await page.waitForURL(/\/stack-planner\?for=pets$/);
  });

  test('nothing moves on its own; tags only swing after a pick', async ({ page }) => {
    await prepare(page);
    await page.goto('/');
    await page.waitForLoadState('load');
    const running = () =>
      page.evaluate(
        () =>
          document
            .querySelector('main')!
            .getAnimations({ subtree: true })
            .filter((a) => {
              return a instanceof CSSAnimation && a.playState === 'running';
            }).length,
      );
    expect(await running()).toBe(0);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.locator('[data-win-tab="1"]').click();
    expect(await running()).toBe(0);
  });

  test('ships WebSite (with SearchAction) and Organization JSON-LD', async ({ page }) => {
    await prepare(page);
    await page.goto('/');
    // One script with every node in its graph (src/layouts/BaseLayout.astro).
    const script = page.locator('script[type="application/ld+json"]');
    await expect(script).toHaveCount(1);
    const { '@graph': ld } = JSON.parse((await script.textContent())!) as {
      '@graph': Record<string, unknown>[];
    };
    const site = ld.find((x) => x['@type'] === 'WebSite') as {
      potentialAction?: { target?: { urlTemplate?: string } };
    };
    expect(site?.potentialAction?.target?.urlTemplate).toMatch(
      /\/search\?q=\{search_term_string\}$/,
    );
    expect(ld.some((x) => x['@type'] === 'Organization' && typeof x.name === 'string')).toBe(true);
  });
});

test.describe('command palette', () => {
  test('Ctrl+K opens it, "pre" finds Prestige, Esc closes, Enter opens the active result', async ({
    page,
  }) => {
    await prepare(page);
    await page.goto('/');
    const dialog = page.locator('dialog[data-palette]');
    const input = page.getByRole('combobox', { name: /search/i });

    await page.keyboard.press('Control+k');
    await expect(dialog).toBeVisible();
    await expect(input).toBeFocused();
    await input.pressSequentially('pre');
    const prestige = dialog.getByRole('option', { name: /Prestige/ }).first();
    await expect(prestige).toBeVisible();
    // Wait for the search results (not the idle suggestions, which also list Prestige).
    await expect(dialog.locator('[data-palette-count]')).toContainText(/\d+ results?/);
    // The first result is active and announced through aria-activedescendant.
    await expect(input).toHaveAttribute('aria-expanded', 'true');
    const activeId = await input.getAttribute('aria-activedescendant');
    expect(activeId).toBeTruthy();
    await expect(dialog.locator(`#${activeId}`)).toHaveAttribute('aria-selected', 'true');

    // Arrow keys move the active row.
    await page.keyboard.press('ArrowDown');
    expect(await input.getAttribute('aria-activedescendant')).not.toBe(activeId);
    await page.keyboard.press('ArrowUp');
    expect(await input.getAttribute('aria-activedescendant')).toBe(activeId);

    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();

    // "/" opens it too (when not typing in a field).
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.press('/');
    await expect(dialog).toBeVisible();
    await input.pressSequentially('pre');
    await expect(dialog.getByRole('option', { name: /Prestige/ }).first()).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await page.keyboard.press('Enter');
    await page.waitForURL(/\/themes\/prestige$/, { waitUntil: 'domcontentloaded' });
  });

  test('"/" typed into a field is left alone', async ({ page }) => {
    await prepare(page);
    await page.goto('/search');
    const field = page.locator('#search-q');
    await field.focus();
    await page.keyboard.type('a/b');
    await expect(field).toHaveValue('a/b');
    await expect(page.locator('dialog[data-palette]')).toBeHidden();
  });

  test('the search trigger opens it instead of navigating', async ({ page }) => {
    await prepare(page);
    await page.goto('/');
    // The header on wide screens, the bottom bar on phones.
    await page
      .locator('header [data-palette-open]:visible, [data-bnav-search]:visible')
      .first()
      .click();
    await expect(page.locator('dialog[data-palette]')).toBeVisible();
    expect(new URL(page.url()).pathname).toBe('/');
  });

  test('shows an empty state for no matches and recent searches afterwards', async ({ page }) => {
    await prepare(page);
    await page.goto('/');
    const dialog = page.locator('dialog[data-palette]');
    await page.keyboard.press('Control+k');
    const input = page.getByRole('combobox', { name: /search/i });
    await input.pressSequentially('zzzzzz');
    await expect(dialog.locator('[data-palette-state]')).toContainText('zzzzzz');
    // It offers pages to open instead, the first one ready for Enter, and remembers the query.
    await expect(dialog.getByRole('option').first()).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('Enter');
    await page.waitForURL((url) => url.pathname !== '/', { waitUntil: 'domcontentloaded' });
    await page.keyboard.press('Control+k');
    await expect(dialog.getByRole('option', { name: 'zzzzzz' })).toBeVisible();
  });
});
