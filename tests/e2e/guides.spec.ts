import { expect, test } from '@playwright/test';
import { GUIDES } from '../../src/components/guides/registry';
import { expectHealthyPage, prepare } from './helpers';

/** /guides and every guide. Runs at 390px and 1440px (playwright.config.ts). */

test.describe('guides', () => {
  test('the front page leads with findings and links every guide and the teardowns', async ({
    page,
  }) => {
    await expectHealthyPage(page, '/guides');
    for (const g of GUIDES)
      await expect(page.locator(`main a[href="/guides/${g.slug}"]`).first()).toBeAttached();
    expect(await page.locator('main a[href^="/teardowns/"]').count()).toBeGreaterThan(3);
    // The lead story quotes live numbers next to its chart.
    await expect(page.locator('.front__lead h3')).toContainText(/\d+ of [\d,]+ stores/);
    const ld = (await page.locator('script[type="application/ld+json"]').allTextContents()).join(
      '',
    );
    expect(ld).toContain('"ItemList"');
  });

  for (const g of GUIDES) {
    test(`guide is healthy and complete: ${g.slug}`, async ({ page }) => {
      await expectHealthyPage(page, `/guides/${g.slug}`);
      await expect(page.locator('h1')).toHaveText(g.title);
      const text = (await page.locator('main').innerText()).replace(/\s+/g, ' ');
      expect(text).not.toMatch(/undefined|NaN|\[object|Infinity/);
      // Says what was counted and when, and who wrote it.
      await expect(page.locator('.guide__by')).toContainText('Editorial team');
      await expect(page.locator('.guide__by')).toContainText(/Counted on [\d,]+ .*\d{4}/);
      const ld = (await page.locator('script[type="application/ld+json"]').allTextContents()).join(
        '',
      );
      for (const key of ['"Article"', 'BreadcrumbList', 'datePublished', 'dateModified', '"image"'])
        expect(ld).toContain(key);
      // Every entry of the contents list has its section.
      const targets = await page
        .locator('.guide__toc a')
        .evaluateAll((els) => els.map((el) => el.getAttribute('href')!));
      expect(targets.length).toBeGreaterThan(2);
      for (const id of targets) await expect(page.locator(id)).toHaveCount(1);
      for (const slug of g.related)
        await expect(page.locator(`.guide__read a[href="/guides/${slug}"]`)).toBeVisible();
    });
  }

  test('contents list on wide screens only, and it jumps to the section', async ({ page }) => {
    await prepare(page);
    await page.goto('/guides/most-used-shopify-themes');
    const wide = (page.viewportSize()?.width ?? 0) >= 1200;
    await expect(page.locator('.guide__toc')).toBeVisible({ visible: wide });
    if (!wide) return;
    await page.locator('.guide__toc a').last().click();
    await expect(page.locator('#choice')).toBeInViewport();
  });

  test('chart rows carry their label and value as text', async ({ page }) => {
    await prepare(page);
    await page.goto('/guides/most-used-shopify-themes');
    const rows = page.locator('.bars').first().locator('.bars__row');
    expect(await rows.count()).toBeGreaterThan(5);
    for (const row of await rows.all()) {
      await expect(row.locator('.bars__name')).toHaveText(/\S/);
      await expect(row.locator('.bars__value')).toHaveText(/\d/);
      await expect(row.locator('.bars__fill')).toHaveAttribute('aria-hidden', 'true');
    }
  });

  test('an unknown guide is a 404', async ({ page }) => {
    await expectHealthyPage(page, '/guides/does-not-exist', { status: 404 });
  });
});
