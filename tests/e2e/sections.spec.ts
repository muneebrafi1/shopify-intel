import { expect, test, type Page } from '@playwright/test';
import { expectHealthyPage, prepare } from './helpers';

/**
 * Sections library: /sections, /sections/<type>, /sections/<type>/<id>.
 * Runs at 390px and 1440px (see playwright.config.ts).
 *
 * The library only lists real captures. A database seeded without any (npm run setup) has an empty
 * library, so tests that need examples ask the API which types have enough and skip when none do.
 */

const CARD_LINKS = '[data-sgrid-cards] [data-ccard-link]';
const isDesktop = (name: string) => name.startsWith('desktop');

/** The first of the candidate types with at least `min` examples to browse. */
async function typeWith(page: Page, min: number, candidates = ['hero', 'header', 'reviews']) {
  for (const type of candidates) {
    const res = await page.request.get(`/api/v1/sections?type=${type}&limit=1&facets=false`);
    const body = (await res.json()) as { meta: { pagination: { total: number } } };
    if (body.meta.pagination.total >= min) return type;
  }
  test.skip(true, `no section type with ${min} captures in this database`);
  return '';
}

/** A real section id of a type, read from the type page's first card. */
async function firstSection(page: Page, min = 3, candidates?: string[]) {
  await prepare(page);
  const type = await typeWith(page, min, candidates);
  await page.goto(`/sections/${type}`);
  const href = (await page.locator(CARD_LINKS).first().getAttribute('href'))!;
  expect(href).toMatch(new RegExp(`^/sections/${type}/\\d+$`));
  return { type, href, id: href.split('/').pop()! };
}

test.describe('sections pages are healthy', () => {
  for (const path of [
    '/sections',
    '/sections?device=mobile',
    '/sections?page=product&device=desktop',
    '/sections?sort=store',
    '/sections?q=zzzzqqxx',
    '/sections?theme=no-such-theme',
  ]) {
    test(path, async ({ page }) => {
      await expectHealthyPage(page, path);
    });
  }

  test('type pages, in every shape', async ({ page }) => {
    await prepare(page);
    await typeWith(page, 1);
    // Wide, tall and strip crops each get their own layout.
    for (const type of ['hero', 'buy-box', 'announcement-bar']) {
      const res = await page.request.get(`/sections/${type}`);
      if (res.status() === 200) await expectHealthyPage(page, `/sections/${type}`);
    }
    await expectHealthyPage(page, '/sections/hero?device=mobile');
    await expectHealthyPage(page, '/sections/hero?theme=no-such-theme');
  });

  test('section detail', async ({ page }) => {
    const { href } = await firstSection(page);
    await expectHealthyPage(page, href);
  });

  test('section detail with a tall crop', async ({ page }) => {
    const { href } = await firstSection(page, 1, ['buy-box', 'product-grid']);
    await expectHealthyPage(page, href);
  });

  test('unknown types and ids are 404s', async ({ page }) => {
    await expectHealthyPage(page, '/sections/no-such-type', { status: 404 });
    await prepare(page);
    for (const path of ['/sections/hero/999999999', '/sections/hero/abc', '/sections/hero/0']) {
      const res = await page.goto(path);
      expect(res?.status(), path).toBe(404);
    }
  });

  test('an id under the wrong type redirects to its real type', async ({ page }) => {
    const { type, id } = await firstSection(page);
    const res = await page.request.get(`/sections/footer/${id}`, { maxRedirects: 0 });
    expect(res.status()).toBe(301);
    expect(res.headers()['location']).toMatch(new RegExp(`/sections/${type}/${id}$`));
  });
});

test.describe('search engines', () => {
  test('type pages are indexed, single examples are not', async ({ page }) => {
    const { type, href } = await firstSection(page, 5);
    // The count goes when the title would be too long with it.
    await expect(page).toHaveTitle(/^Shopify .+ examples/);
    await expect(page.locator('meta[name="robots"][content*="noindex"]')).toHaveCount(0);
    const ld: any[] = JSON.parse(
      (await page.locator('script[type="application/ld+json"]').textContent())!,
    )['@graph'];
    expect(ld.some((x) => x['@type'] === 'BreadcrumbList')).toBe(true);
    const list = ld.find((x) => x['@type'] === 'CollectionPage')?.mainEntity;
    expect(list?.itemListElement[0].item['@type']).toBe('ImageObject');
    expect(list?.itemListElement[0].item.url).toContain(`/sections/${type}/`);

    await page.goto(href);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
    await page.goto(`/sections/${type}?device=mobile&page=home`);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  });
});

test.describe('library browsing', () => {
  test('every type with captures has a card with real crops, only on the plain library', async ({
    page,
  }) => {
    await prepare(page);
    const types = (await (await page.request.get('/api/v1/section-types')).json()) as {
      data: { items: Array<{ slug: string; count: number }> };
    };
    const found = types.data.items.filter((t) => t.count > 0);
    test.skip(found.length === 0, 'no captures in this database');
    await page.goto('/sections');
    const cards = page.locator('.shelf .tcard');
    await expect(cards).toHaveCount(found.length);
    for (const t of found)
      await expect(page.locator(`.shelf .tcard a[href="/sections/${t.slug}"]`)).toHaveCount(1);
    const pictures = await cards.evaluateAll((els) =>
      els.map((el) => el.querySelectorAll('img').length),
    );
    expect(pictures.every((n) => n >= 1)).toBe(true);
    await page.goto('/sections?device=mobile');
    await expect(page.locator('.shelf')).toHaveCount(0);
  });

  test('a device without pictures cannot be chosen, and an old link to it says so', async ({
    page,
  }) => {
    await prepare(page);
    const types = (await (await page.request.get('/api/v1/section-types')).json()) as {
      data: { items: Array<{ slug: string; stores: number }> };
    };
    let type = '';
    for (const t of types.data.items) {
      const res = await page.request.get(`/api/v1/sections?type=${t.slug}&limit=1`);
      const { devices } = ((await res.json()) as { data: { facets: { devices: unknown[] } } }).data
        .facets;
      if (devices.length === 1 && t.stores > 0) type = t.slug;
      if (type) break;
    }
    test.skip(!type, 'every type has pictures on both devices');
    await page.goto(`/sections/${type}`);
    const device = page.getByRole('group', { name: 'Device' });
    await expect(device.locator('.seg__item--off')).toHaveCount(1);
    await expect(device.locator('.seg__item--off')).toContainText(/no (phone|desktop) pictures/);
    await expect(page.locator('.ph__desc')).toContainText(/on (phone|desktop) only/);
    await page.goto(`/sections/${type}?device=mobile`);
    if ((await device.locator('.seg__item--off').getAttribute('data-value')) === 'mobile') {
      await expect(page.locator('.lib__notice')).toContainText(
        'No phone pictures of this part yet',
      );
      expect(await page.locator(CARD_LINKS).count()).toBeGreaterThan(0);
    }
  });

  test('counts are the examples the page really has', async ({ page }) => {
    await prepare(page);
    const type = await typeWith(page, 10, ['hero', 'header']);
    await page.goto('/sections');
    const said = page.locator(`.tcard:has(a[href="/sections/${type}"]) .tcard__count`);
    const count = Number((await said.textContent())!.replace(/\D/g, ''));
    await page.goto(`/sections/${type}`);
    await expect(page.locator('.ph__desc')).toContainText(
      `${count.toLocaleString('en-US')} examples`,
    );
    expect(Number(await page.locator('[data-sgrid]').getAttribute('data-total'))).toBe(count);
    // An app or theme in the findings has as many examples as it says.
    const row = page.locator('.rby__row', { has: page.locator('a[href*="theme="]') }).first();
    const listed = Number((await row.locator('.rby__n').textContent())!.replace(/\D/g, ''));
    await row.locator('.rby__name').click();
    await page.waitForURL(/theme=/);
    expect(Number(await page.locator('[data-sgrid]').getAttribute('data-total'))).toBe(listed);
  });

  test('a type pill / the filter sheet narrows the wall', async ({ page }, info) => {
    await prepare(page);
    const type = await typeWith(page, 3, ['hero', 'header']);
    const name = type === 'hero' ? /^Hero$/ : /^Header$/;
    await page.goto('/sections');
    const all = Number(await page.locator('[data-sgrid]').getAttribute('data-total'));
    if (isDesktop(info.project.name)) {
      await page.locator('.fbar__pills a', { hasText: name }).click();
    } else {
      await page.getByRole('button', { name: /Filters/ }).click();
      await page.locator('#filter-sheet a', { hasText: name }).click();
      await page.getByRole('button', { name: /^Show \d/ }).click();
    }
    await expect(page).toHaveURL(new RegExp(`/sections/${type}$`));
    const narrowed = Number(await page.locator('[data-sgrid]').getAttribute('data-total'));
    expect(narrowed).toBeGreaterThan(0);
    expect(narrowed).toBeLessThan(all);
    // The selected pill is marked and scrolled into view.
    const current = page.locator('.fbar__pills a[aria-current="true"]');
    await expect(current).toHaveText(name);
    await expect(current).toBeInViewport();
    const hrefs = await page
      .locator(CARD_LINKS)
      .evaluateAll((els) => els.map((a) => a.getAttribute('href') ?? ''));
    expect(hrefs.length).toBeGreaterThan(0);
    expect(hrefs.every((h) => h.startsWith(`/sections/${type}/`))).toBe(true);
  });

  test('the device switch keeps only that device, and links keep each other', async ({ page }) => {
    await prepare(page);
    const type = await typeWith(page, 3, ['hero']);
    await page.goto('/sections');
    const device = page.getByRole('group', { name: 'Device' });
    await device.getByRole('link', { name: 'Phone' }).click();
    await expect(page).toHaveURL(/\/sections\?device=mobile$/);
    await expect(device.locator('[aria-current="true"]')).toContainText('Phone');
    const cards = page.locator('[data-sgrid-cards] .ccard');
    await expect(cards.first()).toBeVisible();
    const classes = await cards.evaluateAll((els) => els.map((el) => el.className));
    expect(classes.every((c) => c.includes('ccard--mobile'))).toBe(true);
    await expect(page.locator(`.fbar__pills a[href^="/sections/${type}"]`).first()).toHaveAttribute(
      'href',
      `/sections/${type}?device=mobile`,
    );
  });

  test('an industry changes the wall in place, and back undoes it', async ({ page }, info) => {
    await prepare(page);
    await typeWith(page, 10, ['hero']);
    await page.goto('/sections/hero');
    const wall = page.locator('[data-sgrid]');
    const all = Number(await wall.getAttribute('data-total'));
    await page.evaluate(() => ((window as unknown as { kept: boolean }).kept = true));
    if (isDesktop(info.project.name)) {
      await page.locator('.fpill summary', { hasText: 'Industry' }).click();
      await page.locator('.fpill__menu a', { hasText: 'Apparel' }).click();
    } else {
      await page.getByRole('button', { name: /Filters/ }).click();
      await page.locator('#filter-sheet a', { hasText: 'Apparel' }).click();
      await page.getByRole('button', { name: /^Show \d/ }).click();
    }
    await expect(page).toHaveURL(/\/sections\/hero\?industry=apparel$/);
    await expect(page.locator('.fbar__active')).toContainText('Industry: Apparel');
    expect(Number(await wall.getAttribute('data-total'))).toBeLessThan(all);
    const captions = await page.locator('[data-sgrid-cards] .ccard__meta').allTextContents();
    expect(captions.every((c) => c.trim().startsWith('Apparel'))).toBe(true);
    // The same document: nothing was loaded again.
    expect(await page.evaluate(() => (window as unknown as { kept?: boolean }).kept)).toBe(true);
    // The viewer steps through the new list.
    await page.locator(CARD_LINKS).first().click();
    await expect(page.locator('[data-lb-total]')).toHaveText(
      (await wall.getAttribute('data-total'))!,
    );
    await page.keyboard.press('Escape');
    await expect(page).toHaveURL(/industry=apparel$/);
    await page.goBack();
    await expect(page).toHaveURL(/\/sections\/hero$/);
    await expect(wall).toHaveAttribute('data-total', String(all));
  });

  test('crops keep their own shape and fill each row', async ({ page }, info) => {
    test.skip(!isDesktop(info.project.name), 'rows exist from 640px');
    await prepare(page);
    await typeWith(page, 10, ['hero']);
    await page.goto('/sections/hero');
    const rows = await page.locator('[data-sgrid-cards] .wall__row').evaluateAll((els) =>
      els.map((row) => {
        const crops = [...row.querySelectorAll<HTMLElement>('.crop')].map((c) =>
          c.getBoundingClientRect(),
        );
        return {
          full: !row.querySelector('.wall__rest'),
          heights: crops.map((c) => c.height),
          gap: row.getBoundingClientRect().right - Math.max(...crops.map((c) => c.right)),
        };
      }),
    );
    for (const row of rows) {
      expect(Math.max(...row.heights) - Math.min(...row.heights)).toBeLessThan(2);
      if (row.full) expect(Math.abs(row.gap)).toBeLessThan(2);
    }
  });

  test('search resolves to a type, an app or a store, and says when nothing matches', async ({
    page,
  }, info) => {
    await prepare(page);
    if (isDesktop(info.project.name)) {
      await page.goto('/sections?device=mobile');
      const box = page.getByRole('searchbox', { name: /Type, theme, app or store/ });
      await box.fill('header');
      await box.press('Enter');
      await expect(page).toHaveURL(/\/sections\/header\?device=mobile$/);
    }
    const app = await page.request.get('/sections?q=loox', { maxRedirects: 0 });
    expect(app.headers()['location']).toMatch(/\/sections\?app=loox$/);

    await page.goto('/sections?q=zzzzqqxx');
    await expect(page.locator('.lib__results')).toContainText('Nothing in the library matches');
    await expect(page.locator('.lib__results a[href^="/search?q="]')).toHaveCount(1);
  });

  test('"Show more" appends the next page in place', async ({ page }) => {
    await prepare(page);
    await typeWith(page, 30);
    await page.goto('/sections');
    const cards = page.locator('[data-sgrid-cards] .ccard');
    const before = await cards.count();
    const more = page.locator('[data-sgrid-more]');
    await expect(more).toHaveAttribute('href', /cursor=.+&p=2/);
    await more.click();
    await expect(cards).toHaveCount(before * 2);
    await expect(page).toHaveURL(/\/sections$/);
    await expect(page.locator('[data-sgrid-range]')).toHaveText(String(before * 2));
    const ids = await cards.evaluateAll((els) =>
      els.map((el) => el.querySelector('[data-ccard-link]')?.getAttribute('href')),
    );
    expect(new Set(ids).size).toBe(ids.length);
  });

  test('"Show more" keeps the sort', async ({ page }) => {
    await prepare(page);
    await typeWith(page, 30);
    await page.goto('/sections?sort=store');
    await expect(page.locator('[data-sgrid-more]')).toHaveAttribute('href', /sort=store/);
    await page.goto((await page.locator('[data-sgrid-more]').getAttribute('href'))!);
    await expect(page.locator('[data-sgrid-status]')).toContainText('Showing 25 to');
  });

  test('"Show more" works without JavaScript', async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await prepare(page);
    const type = await typeWith(page, 30);
    await page.goto(`/sections/${type}`);
    await page.locator('[data-sgrid-more]').click();
    await expect(page).toHaveURL(new RegExp(`/sections/${type}\\?cursor=.+&p=2`));
    await expect(page.locator('[data-sgrid-status]')).toContainText('Showing 25 to');
    await expect(page.locator('[data-sgrid-first]')).toHaveAttribute('href', `/sections/${type}`);
    await context.close();
  });
});

test.describe('section type page', () => {
  test('examples come first, then the guide, the counts and related types', async ({ page }) => {
    await prepare(page);
    const type = await typeWith(page, 10, ['hero', 'header']);
    await page.goto(`/sections/${type}`);
    const top = (sel: string) =>
      page
        .locator(sel)
        .first()
        .evaluate((el) => el.getBoundingClientRect().top + scrollY);
    const [wall, guide, findings, related] = [
      await top('[data-sgrid-cards]'),
      await top('#guide'),
      await top('#findings'),
      await top('#related-types'),
    ];
    expect(wall).toBeLessThan(700);
    expect(guide).toBeGreaterThan(wall);
    expect(findings).toBeGreaterThan(guide);
    expect(related).toBeGreaterThan(findings);
    expect(await page.locator('.tguide__tips > li').count()).toBeGreaterThanOrEqual(4);
    // A theme in the counts filters the wall to its examples.
    const theme = page.locator('a.rby__name[href*="theme="]').first();
    const href = (await theme.getAttribute('href'))!;
    await theme.click();
    await expect(page).toHaveURL(new RegExp(`${href.replace('?', '\\?')}$`));
    await expect(page.locator('.fbar__active')).toContainText('Theme:');
  });
});

test.describe('section detail', () => {
  test('previous and next step through the type, and the page link targets the section', async ({
    page,
  }) => {
    const { type, href, id } = await firstSection(page);
    await page.goto(href);
    await expect(page.getByRole('link', { name: 'See the whole page' })).toHaveAttribute(
      'href',
      new RegExp(`^/stores/[^?]+\\?page=[a-z-]+&device=(desktop|mobile)#section-${id}$`),
    );
    const facts = page.locator('.sf__facts');
    await expect(facts).toContainText('Store');
    await expect(facts).toContainText('Place on the page');

    const next = page.locator('[data-sf-next]');
    const nextHref = await next.getAttribute('href');
    expect(nextHref).toMatch(new RegExp(`^/sections/${type}/\\d+$`));
    await next.click();
    await expect(page).toHaveURL(new RegExp(`${nextHref}$`));
    await page.waitForLoadState('load');
    await expect(page.locator('[data-sf-prev]')).toHaveAttribute('href', href);

    // Arrow keys do the same.
    await page.keyboard.press('ArrowLeft');
    await expect(page).toHaveURL(new RegExp(`${href}$`));
  });

  test('the section is outlined on its full page, with the page’s other sections', async ({
    page,
  }) => {
    const { href, id } = await firstSection(page);
    await page.goto(href);
    const ctx = page.locator(`[data-ctx="${id}"]`);
    await expect(ctx.locator(`.fp__region[data-region="${id}"]`)).toHaveCount(1);
    await expect(ctx.locator('.ctx__row[aria-current="page"]')).toHaveAttribute('href', href);
    // The page starts scrolled to it.
    await expect
      .poll(() =>
        ctx.evaluate((root, sid) => {
          const a = root.querySelector('[data-ctx-scroll]')!.getBoundingClientRect();
          const b = root
            .querySelector(`.fp__region[data-region="${sid}"]`)!
            .getBoundingClientRect();
          return b.top < a.bottom && b.bottom > a.top;
        }, id),
      )
      .toBe(true);
  });

  test('cards open a viewer with its own URL; keys, focus, saving and Esc work', async ({
    page,
  }, info) => {
    const { type, href } = await firstSection(page);
    const first = page.locator(CARD_LINKS).first();
    await first.click();
    const dialog = page.locator('[data-lb]');
    await expect(dialog.locator('[data-section-focus]')).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`${href}$`));
    await expect(page.locator('h1')).toHaveCount(1);

    // Buttons in the fetched markup work too.
    const save = dialog.locator('[data-local-save]').first();
    await save.click();
    await expect(save).toHaveAttribute('aria-pressed', 'true');
    await expect(dialog.locator('.save-toast')).toContainText('Saved');

    if (isDesktop(info.project.name)) {
      await page.keyboard.press('ArrowRight');
    } else {
      // Below 768px it fills the screen, with previous and next in a bottom bar.
      const box = await dialog.boundingBox();
      expect(box?.width).toBeGreaterThanOrEqual(389);
      expect(box?.height).toBeGreaterThanOrEqual(840);
      await dialog.locator('.lb__foot [data-lb-next]').click();
    }
    await expect(dialog.locator('[data-lb-pos]')).toHaveText('2');
    await expect(page).not.toHaveURL(new RegExp(`${href}$`));

    // Focus stays inside the dialog.
    for (let i = 0; i < 20; i++) await page.keyboard.press('Tab');
    expect(await page.evaluate(() => !!document.activeElement?.closest('[data-lb]'))).toBe(true);

    await page.keyboard.press('Escape');
    await expect(dialog).not.toBeVisible();
    await expect(page).toHaveURL(new RegExp(`/sections/${type}$`));
    // Focus goes to the card that was on screen last.
    await expect(page.locator(CARD_LINKS).nth(1)).toBeFocused();
  });
});

test.describe('saved', () => {
  test('explains itself when empty, keeps what is saved, and can undo', async ({ page }) => {
    await expectHealthyPage(page, '/saved');
    await expect(page.locator('h1')).toHaveText('Saved');
    await expect(page.locator('.saved__empty.lead')).toBeVisible();
    await page.evaluate(() =>
      localStorage.setItem(
        'vitrine:saved',
        JSON.stringify([
          { kind: 'theme', id: 'dawn', href: '/themes/dawn', name: 'Dawn', savedAt: 1 },
          { kind: 'app', id: 'klaviyo', href: '/apps/klaviyo', name: 'Klaviyo', savedAt: 1 },
          // Not one of ours: a link that leaves the site is dropped.
          { kind: 'app', id: 'x', href: 'https://example.com', name: 'Elsewhere', savedAt: 1 },
        ]),
      ),
    );
    await page.reload();
    await expect(page.locator('.saved__empty.lead')).toBeHidden();
    const items = page.locator('[data-saved-list] .sitem');
    await expect(items).toHaveCount(2);
    // Saved apps are the start of a plan.
    await expect(page.getByRole('link', { name: 'Plan around this app' })).toHaveAttribute(
      'href',
      '/stack-planner?apps=klaviyo',
    );
    await page.getByRole('button', { name: 'Apps 1' }).click();
    await expect(items).toHaveCount(1);
    await items.first().hover();
    await page.getByRole('button', { name: 'Remove Klaviyo' }).click();
    await expect(items).toHaveCount(1);
    await expect(items.first()).toContainText('Dawn');
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(items).toHaveCount(2);
  });

  test('removing keeps the keyboard in the list, and on the title once it is empty', async ({
    page,
  }) => {
    await prepare(page);
    await page.goto('/saved');
    await page.evaluate(() =>
      localStorage.setItem(
        'vitrine:saved',
        JSON.stringify(
          ['One', 'Two', 'Three'].map((name) => ({
            kind: 'theme',
            id: name.toLowerCase(),
            href: `/themes/${name.toLowerCase()}`,
            name,
            savedAt: 1,
          })),
        ),
      ),
    );
    await page.reload();
    const remove = (name: string) => page.getByRole('button', { name: `Remove ${name}` });
    await remove('Two').focus();
    await page.keyboard.press('Enter');
    await expect(remove('Three')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(remove('One')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.locator('h1')).toBeFocused();
    await expect(page.locator('.saved__empty.lead')).toBeVisible();
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(remove('One')).toBeFocused();
  });

  test('a shared list is looked up again, never trusted from the link', async ({ page }) => {
    await prepare(page);
    const refs = ['theme.dawn', 'app.klaviyo', 'app.no-such-app', 'store.<b>x</b>', 'junk'];
    await page.goto(`/saved#list=${encodeURIComponent(refs.join('~'))}`);
    await expect(page.locator('[data-shared-about]')).toContainText('Someone shared 2 things');
    const items = page.locator('[data-shared-list] .sitem');
    await expect(items).toHaveCount(2);
    await page.getByRole('button', { name: 'Save all of these' }).click();
    await expect(page).toHaveURL(/\/saved$/);
    await expect(page.locator('[data-saved-list] .sitem')).toHaveCount(2);
  });
});
