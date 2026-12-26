import { expect, test } from '@playwright/test';
import { expectHealthyPage, prepare } from './helpers';

/** /teardowns and /teardowns/<slug>. Runs at 390px and 1440px (playwright.config.ts). */

const SLUGS = [
  'fctrylab',
  'fishwife',
  'flybyjing',
  'gravityblankets',
  'lskd',
  'marinelayer',
  'negativeunderwear',
  'saltandstone',
  'switch-nails',
  'thesill',
  'thursdayboots',
  'youngla',
];

test.describe('teardowns', () => {
  test('index is healthy, leads with one store and lists every teardown once', async ({ page }) => {
    await expectHealthyPage(page, '/teardowns');
    await expect(page.locator('.tds__lead .td-card')).toHaveCount(1);
    for (const slug of SLUGS)
      await expect(page.locator(`main a[href="/teardowns/${slug}"]`)).toHaveCount(1);
    expect(await page.locator('.tds__group').count()).toBeGreaterThan(1);
    const ld = (await page.locator('script[type="application/ld+json"]').allTextContents()).join(
      '',
    );
    expect(ld).toContain('"ItemList"');
    const text = await page.locator('main').textContent();
    expect(text).not.toContain('N°');
    expect(text).not.toMatch(/\bsample\b/i);
  });

  for (const slug of SLUGS) {
    test(`detail is healthy: ${slug}`, async ({ page }) => {
      await expectHealthyPage(page, `/teardowns/${slug}`);
      const ld = (await page.locator('script[type="application/ld+json"]').allTextContents()).join(
        '',
      );
      expect(ld).toContain('"Article"');
      expect(ld).toContain('BreadcrumbList');
      // The lessons come before the annotated pages.
      expect(await page.locator('.td__lessons li').count()).toBeGreaterThan(1);
      const lessons = await page.locator('.td__lessons').boundingBox();
      const walk = await page.locator('.td__walk').boundingBox();
      expect(lessons!.y).toBeLessThan(walk!.y);
      await expect(page.locator('.td__sheet a[href^="/stores/"]').first()).toBeVisible();
      await expect(page.locator('.td__byline')).toContainText('Editorial team');
      expect(await page.locator('main').textContent()).not.toContain('N°');
    });
  }

  test('titles use the site typeface and keep the trademark out', async ({ page }) => {
    await prepare(page);
    await page.goto('/teardowns/youngla');
    const h1 = page.locator('h1');
    const font = await h1.evaluate((el) => getComputedStyle(el).fontFamily);
    expect(font).toMatch(/^"?Shopfront Sans/);
    await expect(h1).not.toContainText('Shopify');
    const column = await page.locator('.td-prose').boundingBox();
    expect(column!.width).toBeLessThanOrEqual(701);
  });

  test('each note has the number of the pin on its capture, in order', async ({ page }) => {
    await prepare(page);
    await page.goto('/teardowns/youngla');
    const spots = page.locator('.spot');
    const count = await spots.count();
    expect(count).toBe(5);
    let pinned = 0;
    for (let i = 0; i < count; i++) {
      const spot = spots.nth(i);
      await expect(spot.locator('.spot__n')).toHaveText(String(i + 1));
      // A section that is not on the current capture is a note without a picture.
      if (await spot.locator('.cf').count()) {
        pinned += 1;
        await expect(spot.locator('.cf__pin')).toHaveText(String(i + 1));
        await expect(spot.locator('.cf__outline')).toHaveCount(1);
      }
    }
    expect(pinned).toBeGreaterThan(0);
  });

  test('a note sits next to the spot it talks about', async ({ page }) => {
    await prepare(page);
    await page.goto('/teardowns/youngla');
    const wide = (page.viewportSize()?.width ?? 0) >= 900;
    for (const spot of await page.locator('.spot:has(.cf)').all()) {
      const frame = (await spot.locator('.cf').boundingBox())!;
      const pin = (await spot.locator('.cf__pin').boundingBox())!;
      const label = (await spot.locator('.spot__n').boundingBox())!;
      // The pin is inside the frame, whole.
      expect(pin.x).toBeGreaterThanOrEqual(frame.x - 1);
      expect(pin.x + pin.width).toBeLessThanOrEqual(frame.x + frame.width + 1);
      expect(pin.y).toBeGreaterThanOrEqual(frame.y - 1);
      if (wide) {
        // Beside the capture and level with its pin.
        expect(label.x).toBeGreaterThan(frame.x + frame.width);
        expect(Math.abs(label.y - pin.y)).toBeLessThanOrEqual(14);
      } else {
        // Right under the capture.
        expect(label.y - (frame.y + frame.height)).toBeGreaterThanOrEqual(0);
        expect(label.y - (frame.y + frame.height)).toBeLessThanOrEqual(24);
      }
    }
  });

  test('Trustpilot on YoungLA: teardown, store page and detector say the same', async ({
    page,
  }) => {
    await prepare(page);
    await page.goto('/teardowns/youngla');
    await expect(page.locator('.td__sheet')).toContainText('Trustpilot');
    const prose = page.locator('.td-prose');
    await expect(prose).toContainText('We found eleven apps');
    await expect(prose).toContainText('The eleventh is Trustpilot');
    await expect(prose).not.toContainText('Trustgear');

    const unmatched = /not matched it to a Shopify App Store listing/;
    await page.goto('/stores/youngla.com');
    await expect(page.locator('.sid__answer')).toContainText('11 apps');
    await expect(page.locator('#apps')).toContainText('Trustpilot');
    await expect(page.locator('#apps')).toContainText(unmatched);
    await page.goto('/theme-detector?url=youngla.com');
    await expect(page.locator('#apps')).toContainText('11 apps');
    await expect(page.locator('#apps')).toContainText('Trustpilot');
    await expect(page.locator('#apps')).toContainText(unmatched);
  });

  test('a note never points at something its phone picture leaves out', async ({ page }) => {
    await prepare(page);
    await page.goto('/teardowns/youngla');
    const text = await page.locator('.td__walk').textContent();
    expect(text).not.toMatch(/on the right/i);
    expect(text).not.toContain('Not on the capture');
  });

  test('old links to one capture still open the teardown', async ({ page }) => {
    await expectHealthyPage(page, '/teardowns/youngla?plate=product-desktop');
    await expect(page.locator('#notes')).toBeAttached();
  });

  test('unknown teardown is a 404', async ({ page }) => {
    await expectHealthyPage(page, '/teardowns/does-not-exist', { status: 404 });
  });
});
