import { test, expect } from '@playwright/test';
import { SITE_NAME } from '../../src/config/site';
import { expectHealthyPage, prepare } from './helpers';

test('design system page renders every component cleanly', async ({ page }) => {
  await expectHealthyPage(page, '/design-system');
  await expect(page.locator('[data-fullpage]')).toHaveCount(1);
  // Both theme panels render from the same markup through data-theme subtrees.
  await expect(page.locator('.ds-themepanel[data-theme="light"]')).toHaveCount(1);
  await expect(page.locator('.ds-themepanel[data-theme="dark"]')).toHaveCount(1);
  const panelBg = await page
    .locator('.ds-themepanel')
    .evaluateAll((els) => els.map((el) => getComputedStyle(el).backgroundColor));
  expect(panelBg).toEqual(['rgb(255, 255, 255)', 'rgb(0, 0, 0)']);
  // Every section in the capture has a pinned tag.
  const regions = page.locator('[data-fullpage] .fp__region');
  expect(await regions.count()).toBeGreaterThan(3);
  await expect(page.locator('[data-fullpage] .fp__region .fp__tag')).toHaveCount(
    await regions.count(),
  );
});

test('header: search trigger and navigation adapt to width', async ({ page }) => {
  await prepare(page);
  await page.goto('/design-system');
  const width = page.viewportSize()!.width;
  const header = page.locator('header[data-header]');
  for (const href of ['/stores', '/themes', '/apps', '/sections', '/compare', '/guides']) {
    await expect(header.locator(`.header__nav a[href="${href}"]`)).toHaveCount(1);
  }
  // The one action in the header: check any store.
  await expect(header.getByRole('link', { name: 'Check a store' })).toHaveAttribute(
    'href',
    '/theme-detector',
  );
  // Accounts and Pro only show up on a build with PUBLIC_PRO_ENABLED=1.
  const pro = (await page.request.get('/pro', { maxRedirects: 0 })).status() !== 302;
  await expect(header.locator('a[href="/pro"]')).toHaveCount(pro ? 3 : 0);

  if (width >= 1024) {
    await expect(page.locator('.header__nav')).toBeVisible();
    await expect(page.locator('.search-trigger')).toBeVisible();
    await expect(header.getByRole('button', { name: 'Dark theme' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Open menu' })).toBeHidden();
  } else {
    await expect(page.locator('.header__nav')).toBeHidden();
    const open = page.getByRole('button', { name: 'Open menu' });
    await open.click();
    const menu = page.locator('dialog[data-menu]');
    await expect(menu).toBeVisible();
    await expect(open).toHaveAttribute('aria-expanded', 'true');
    // The sheet has the nav, the tools and the theme switch, and locks page scroll.
    await expect(menu.getByRole('link', { name: /^Stores/ })).toBeVisible();
    await expect(menu.locator('a[href="/theme-detector"]')).toBeVisible();
    await expect(menu.getByRole('radiogroup', { name: 'Theme' })).toBeAttached();
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).overflow)).toBe(
      'hidden',
    );
    await page.getByRole('button', { name: 'Close menu' }).click();
    await expect(menu).toBeHidden();
    // Escape closes it too, and focus returns to the menu button.
    await open.click();
    await expect(menu).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await expect(open).toBeFocused();
  }
});

test('header stays in view, above a hairline, while the page scrolls', async ({ page }) => {
  await prepare(page);
  await page.goto('/design-system');
  await page.evaluate(() => window.scrollTo(0, 600));
  const header = page.locator('header[data-header]');
  await expect(header).toBeInViewport({ ratio: 1 });
  expect(await header.evaluate((el) => getComputedStyle(el).boxShadow)).not.toBe('none');
});

test('names start with the words on the screen, and landmarks differ', async ({ page }) => {
  await prepare(page);
  await page.goto('/themes');
  for (const logo of ['.header__logo:visible', '.footer__logo'])
    await expect(page.locator(logo).first()).toHaveAccessibleName(`${SITE_NAME}, home`);
  if (page.viewportSize()!.width >= 1200) {
    await expect(page.locator('.search-trigger')).toHaveAccessibleName(/^Search\b/);
    await expect(page.locator('.fpill--sort > summary')).toHaveText(/^\s*Sort\s*Most used\s*$/);
    await expect(page.locator('.fpill--sort > summary')).not.toHaveAttribute('aria-label');
  }
  const names = await page
    .locator('nav:visible')
    .evaluateAll((els) =>
      els.map(
        (el) =>
          el.getAttribute('aria-label') ??
          document.getElementById(el.getAttribute('aria-labelledby') ?? '')?.textContent?.trim(),
      ),
    );
  expect(names).toEqual([...new Set(names)]);
});

test('on a phone every shared control is big enough for a finger', async ({ page }) => {
  test.skip(page.viewportSize()!.width >= 640, 'phones');
  await prepare(page);
  await page.goto('/themes');
  const heights = (selector: string) =>
    page
      .locator(`${selector}:visible`)
      .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height));
  const check = async (selectors: string[], least: number) => {
    for (const selector of selectors) {
      const all = await heights(selector);
      expect(all.length, selector).toBeGreaterThan(0);
      expect(Math.min(...all), selector).toBeGreaterThanOrEqual(least);
    }
  };
  await check(['.header__logo', '.footer__logo', '.footer__col a', '.fbar__pills .chip'], 44);
  await check(['.fbar__mobile', '.header__menu-btn', '.bnav__item'], 44);
  await check(['.seg__item'], 40);
  await page.locator('.fbar__mobile').click();
  await check(['.fsheet__chips .chip', '.fsheet__close', '.fsheet__show'], 44);
});

test('forms: inputs carry their hint or error, and the select shows its options', async ({
  page,
}) => {
  await prepare(page);
  await page.goto('/design-system');
  await expect(page.locator('#ds-domain')).toHaveAttribute('aria-describedby', 'ds-domain-hint');
  await expect(page.locator('#ds-domain-hint')).toBeVisible();
  await expect(page.locator('#ds-email-error')).toBeVisible();
  await page.locator('#ds-industry').selectOption('Beauty');
  // The dialog opens, takes the focus and closes with Escape.
  await page.getByRole('button', { name: 'Open a dialog' }).click();
  const dialog = page.getByRole('dialog', { name: 'Remove this board?' });
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});

test('footer: columns, legal entity and disclaimer', async ({ page }) => {
  await prepare(page);
  await page.goto('/design-system');
  const footer = page.locator('footer.footer');
  for (const col of ['Browse', 'Decide', 'Learn', 'About']) {
    await expect(footer.getByRole('navigation', { name: col })).toHaveCount(1);
  }
  for (const href of [
    '/stores',
    '/themes',
    '/apps',
    '/sections',
    '/teardowns',
    '/compare',
    '/alternatives',
    '/theme-detector',
    '/theme-finder',
    '/guides',
    '/developers',
    '/methodology',
    '/about',
    '/affiliate-disclosure',
    '/opt-out',
    '/privacy',
    '/terms',
  ]) {
    await expect(footer.locator(`a[href="${href}"]`)).toHaveCount(1);
  }
  await expect(footer).toContainText(/© \d{4} Xovist/);
  await expect(footer).toContainText('Not affiliated with Shopify Inc.');
  await expect(footer.getByRole('radiogroup', { name: 'Theme' })).toBeVisible();
});

test('segmented and tabs slide one indicator', async ({ page }) => {
  await prepare(page);
  await page.goto('/design-system');
  const seg = page.getByRole('group', { name: 'Billing' });
  await expect(seg).toHaveAttribute('data-indicator-ready', '');
  const x = () => seg.evaluate((el) => getComputedStyle(el).getPropertyValue('--ind-x'));
  const before = await x();
  await seg.getByRole('button', { name: /Yearly/ }).click();
  await expect(seg.getByRole('button', { name: /Yearly/ })).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(x).not.toBe(before);
  await expect(page.getByRole('navigation', { name: 'Page type' })).toHaveAttribute(
    'data-indicator-ready',
    '',
  );
});
