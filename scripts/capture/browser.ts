/**
 * Browser side of the capture pipeline: open a store page like a visitor would, get popups and
 * consent banners out of the way, load lazy content, then take a full-page screenshot and read
 * the section boxes from the DOM. No logins, no form submissions, no bypassing of bot checks:
 * a page that does not render plainly is reported as failed.
 */
import { identify } from '../crawl/robots.ts';
import type { Browser, BrowserContextOptions, Page } from '@playwright/test';
import type { RawSection } from './classify.ts';
import sharp from 'sharp';
import { measureBlank } from './blank.ts';

export type CaptureDevice = 'desktop' | 'mobile';

export interface DeviceProfile {
  viewport: { width: number; height: number };
  deviceScaleFactor: number;
  /** Captures are cut at this CSS height (WebP is limited to 16383 px per side). */
  maxHeight: number;
  context: BrowserContextOptions;
}

const CHROME_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36';
const IPHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';

export const DEVICE_PROFILES: Record<CaptureDevice, DeviceProfile> = {
  desktop: {
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
    maxHeight: 14000,
    context: { userAgent: identify(CHROME_UA) },
  },
  mobile: {
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    maxHeight: 8000,
    context: { userAgent: identify(IPHONE_UA), isMobile: true, hasTouch: true },
  },
};

export interface PageCapture {
  url: string;
  /** One full-page PNG, or viewport tiles to stitch (document y in CSS px) for `stitch`. */
  png?: Buffer;
  tiles?: Array<{ y: number; png: Buffer }>;
  viewportHeight: number;
  /** CSS px of the stored capture (after the height cap). */
  width: number;
  height: number;
  fullHeight: number;
  truncated: boolean;
  deviceScaleFactor: number;
  sections: RawSection[];
  title: string;
}

export type CaptureFailure =
  | 'not-shopify'
  | 'password'
  | 'challenge'
  | 'http'
  | 'empty'
  /** Big parts stayed blank, also on the second, slower try. */
  | 'half-loaded';

export class CaptureError extends Error {
  readonly reason: CaptureFailure;
  constructor(reason: CaptureFailure, message: string) {
    super(message);
    this.reason = reason;
  }
}

/** Accept/close buttons of the usual consent tools and store popups (clicked when visible). */
const DISMISS_SELECTORS = [
  '#onetrust-accept-btn-handler',
  '#CybotCookiebotDialogBodyLevelButtonLevelOptinAllowAll',
  '.shopify-pc__banner__btn-accept',
  '[data-testid="uc-accept-all-button"]',
  '.cc-allow',
  '.klaviyo-close-form',
  '[aria-label="Close dialog"]',
  '[aria-label="Close form"]',
  '[aria-label="Close popup"]',
  '.needsclick[aria-label*="close" i]',
  '#attentive_overlay [aria-label*="close" i]',
  '.privy-dismiss-content',
  '.modal [aria-label*="close" i]',
  'button.popup-close',
  '[class*="sleeknote" i] button',
  '[class*="sleeknote" i] [aria-label*="close" i]',
  '[class*="announcement" i] button[aria-label*="close" i]',
  '[class*="announcement" i] [aria-label="Close"]',
];

/** Third-party widgets that float over the page; hidden, never interacted with. */
const HIDE_CSS = `
  #shopify-pc__banner, #onetrust-consent-sdk, #CybotCookiebotDialog, .cc-window, #usercentrics-root,
  #attentive_overlay, #attentive_creative, [id^="attentive"], .privy-popup-container, #privy-container,
  .kl-private-reset-css-Xuajs1, div[class*="klaviyo-form"][role="dialog"], [data-testid="POPUP"],
  #gorgias-chat-container, #launcher, #shopify-chat, inbox-online-store-chat, #chat-button,
  iframe[title*="chat" i], iframe[id*="chat" i], #tidio-chat, #hubspot-messages-iframe-container,
  .fb_dialog, #smile-ui-container, #smile-ui-lite-launcher-frame-container, #ps__widget,
  #shopify-section-popup, .geolocation-popup, #recover-popup, [id*="cookie-banner" i],
  pandectes-cmp, #pandectes-banner, #cmplz-cookiebanner-container, .termly-styles-root,
  #truste-consent-track, #cookie-law-info-bar, .cky-consent-container, #ccc,
  iframe[src*="sleeknote" i], [class*="sleeknote" i], [id*="sleeknote" i],
  [class*="sn-popup" i], [id*="sn_overlay" i] {
    display: none !important;
  }
  html, body { overflow: visible !important; }
`;

async function dismissOverlays(page: Page) {
  for (const sel of DISMISS_SELECTORS) {
    const el = page.locator(sel).first();
    if (await el.isVisible().catch(() => false)) await el.click({ timeout: 1500 }).catch(() => {});
  }
  await page.keyboard.press('Escape').catch(() => {});
  // Sleeknote and similar geo dialogs often live in a cross-origin or same-origin iframe.
  for (const frame of page.frames()) {
    if (frame === page.mainFrame()) continue;
    for (const sel of [
      '[aria-label*="close" i]',
      'button[aria-label*="close" i]',
      'button:has-text("×")',
      'button:has-text("✕")',
      '[class*="close" i]',
    ]) {
      const el = frame.locator(sel).first();
      if (await el.isVisible().catch(() => false))
        await el.click({ timeout: 1500 }).catch(() => {});
    }
    await frame
      .evaluate(() => {
        const re = /your location is set|select location|update your location|we think you.?re in/i;
        for (const el of Array.from(
          document.querySelectorAll<HTMLElement>('button, [role="button"], a, div'),
        )) {
          const r = el.getBoundingClientRect();
          if (r.width < 16 || r.height < 16 || r.width > 80 || r.height > 80) continue;
          const label = `${el.getAttribute('aria-label') ?? ''} ${el.textContent ?? ''}`.trim();
          if (/close|×|✕/i.test(label)) {
            (el as HTMLElement).click();
            return;
          }
        }
        for (const el of Array.from(document.body?.querySelectorAll<HTMLElement>('*') ?? [])) {
          if (re.test((el.innerText || '').slice(0, 400))) {
            const root = el.closest(
              '[role="dialog"], [class*="popup" i], [class*="modal" i], body',
            );
            (root as HTMLElement | null)?.style.setProperty('display', 'none', 'important');
          }
        }
      })
      .catch(() => {});
  }
  await page.addStyleTag({ content: HIDE_CSS }).catch(() => {});
  // Hide large fixed/absolute iframes that cover the first fold (Sleeknote, similar widgets).
  await page
    .evaluate(() => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      for (const iframe of Array.from(document.querySelectorAll('iframe'))) {
        const r = iframe.getBoundingClientRect();
        const cs = getComputedStyle(iframe);
        const z = Number.parseInt(cs.zIndex, 10) || 0;
        // Hero and section videos (Shopify, Vimeo, etc.) often sit in an iframe inside the
        // theme section. Hiding every large iframe blanks those first folds.
        const inContent = !!iframe.closest(
          'main, #MainContent, .shopify-section, [class*="video" i], [class*="hero" i], [class*="slideshow" i], [class*="banner" i]',
        );
        if (inContent && z < 100) continue;
        const covers = r.width * r.height > vw * vh * 0.15;
        const overlay =
          (cs.position === 'fixed' || cs.position === 'absolute') &&
          r.height > 120 &&
          r.width > 200;
        if (covers || overlay) iframe.style.setProperty('display', 'none', 'important');
      }
    })
    .catch(() => {});
  // Anything else that floats over the page outside the theme's header: chat bubbles, promo
  // modals, geo popups. Fixed elements inside header-group sections (sticky headers) stay.
  await page.evaluate(() => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const locRe = /select location|your location is set|update your location|we think you.?re in/i;
    for (const el of Array.from(document.body.querySelectorAll<HTMLElement>('*'))) {
      const cs = getComputedStyle(el);
      if (cs.position !== 'fixed' && cs.position !== 'absolute' && cs.position !== 'sticky')
        continue;
      const r = el.getBoundingClientRect();
      // The store's own header, also when the theme builds it from plain divs: a full-width bar at
      // the top with several links in it. Hiding it leaves a blank strip and no logo.
      const inHeader =
        !!el.closest('.shopify-section-group-header-group, header, [id*="header" i]') ||
        (r.top <= 160 &&
          r.height < vh * 0.35 &&
          r.width >= vw * 0.8 &&
          el.querySelectorAll('a[href]').length >= 3);
      const z = Number.parseInt(cs.zIndex, 10) || 0;
      const text = (el.innerText || '').slice(0, 400);
      // Location / geo sheets are often position:absolute and sit over the first fold.
      if (locRe.test(text) && r.height > 80) {
        el.style.setProperty('display', 'none', 'important');
        continue;
      }
      if (inHeader || cs.position === 'sticky') continue;
      // Consent tools often mount a zero-size custom element whose shadow root draws the dialog.
      if ((r.width === 0 || r.height === 0) && !(el.shadowRoot && z >= 1000)) continue;
      const inContent = !!el.closest(
        'main, #MainContent, .shopify-section:not(.shopify-section-group-header-group)',
      );
      const overlayish =
        /dialog|popup|modal|consent|cookie|newsletter|overlay|drawer|geolocation/i.test(
          `${el.className} ${el.id} ${el.getAttribute('role') ?? ''}`,
        );
      const covers = (r.width * r.height) / (vw * vh) > 0.15;
      // Large absolute/fixed media inside a theme section is the hero, not an overlay.
      if (inContent && !overlayish && z < 100) continue;
      if (covers || z >= 1000 || (cs.position === 'fixed' && r.width < vw * 0.6))
        el.style.setProperty('display', 'none', 'important');
    }
    // Sleeknote (and similar) mounts a 0×0 custom-element host; the dialog is painted
    // from an open shadow root, so light-DOM querySelectorAll never sees it. Its
    // :host { display:block !important } also beats an inline display:none, so remove.
    for (const el of Array.from(document.body.querySelectorAll<HTMLElement>('*'))) {
      if (/^sleeknote/i.test(el.tagName)) {
        el.remove();
        continue;
      }
      if (!el.shadowRoot) continue;
      const hr = el.getBoundingClientRect();
      if (hr.width >= 8 && hr.height >= 8) continue;
      for (const child of Array.from(el.shadowRoot.querySelectorAll<HTMLElement>('*'))) {
        const childCs = getComputedStyle(child);
        const cr = child.getBoundingClientRect();
        if (
          (childCs.position === 'fixed' || childCs.position === 'absolute') &&
          cr.width * cr.height > vw * vh * 0.15
        ) {
          el.remove();
          break;
        }
      }
    }
    document.documentElement.style.setProperty('overflow', 'visible', 'important');
    document.body.style.setProperty('overflow', 'visible', 'important');
  });
}

/** Overlay a pre-scroll first viewport onto a full-page shot so hero media survives lazy-scroll. */
async function compositeFirstFold(full: Buffer, fold: Buffer): Promise<Buffer> {
  const foldMeta = await sharp(fold).metadata();
  const fullMeta = await sharp(full).metadata();
  if (!foldMeta.width || !foldMeta.height || foldMeta.width !== fullMeta.width) return full;
  return sharp(full)
    .composite([{ input: fold, top: 0, left: 0 }])
    .png()
    .toBuffer();
}

/**
 * Some themes scroll a box inside the page instead of the page. The page then measures one screen
 * and the picture ends there, so the box is opened up first.
 */
async function openInnerScroller(page: Page) {
  await page.evaluate(() => {
    const vh = window.innerHeight;
    if (document.documentElement.scrollHeight > vh * 1.2) return;
    const boxes = Array.from(document.querySelectorAll<HTMLElement>('body, body *')).filter(
      (el) => el.scrollHeight > vh * 1.5 && el.clientHeight >= vh * 0.6 && el.clientWidth > 300,
    );
    for (const box of boxes) {
      for (let el: HTMLElement | null = box; el; el = el.parentElement) {
        el.style.setProperty('height', 'auto', 'important');
        el.style.setProperty('max-height', 'none', 'important');
        el.style.setProperty('overflow', 'visible', 'important');
      }
    }
  });
}

/**
 * Goes down the page the way a reader does: a bit more than half a screen at a time, staying until
 * the pictures in view have arrived. Sections that only build themselves in view (reviews, videos,
 * customer photos) need that pause; without it they stay empty in the picture.
 */
async function loadLazyContent(page: Page, maxHeight: number, patience = 1) {
  await page.evaluate(
    async ({ limit, patience }) => {
      const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
      document
        .querySelectorAll('img[loading="lazy"], iframe[loading="lazy"]')
        .forEach((el) => el.setAttribute('loading', 'eager'));
      const waiting = () =>
        Array.from(document.images).some((img) => {
          const r = img.getBoundingClientRect();
          const inView = r.width > 40 && r.height > 40 && r.bottom > 0 && r.top < innerHeight;
          return inView && !(img.complete && img.naturalWidth > 0);
        });
      const settle = async () => {
        await sleep(750 * patience);
        for (let waited = 0; waiting() && waited < 2500 * patience; waited += 150) await sleep(150);
      };
      const step = Math.round(window.innerHeight * 0.6);
      const end = () => Math.min(document.documentElement.scrollHeight, limit + 2000);
      for (let y = step; y < end(); y += step) {
        window.scrollTo(0, y);
        await settle();
      }
      window.scrollTo(0, 0);
      // Hero videos and slideshows often go blank after the scroll pass; show a still frame
      // and give them a moment to paint before we screenshot from the top.
      document.querySelectorAll('video').forEach((v) => {
        try {
          v.pause();
          if (v.readyState >= 1 && v.currentTime < 0.05) v.currentTime = 0.15;
        } catch {
          /* autoplay / CORS can refuse a seek */
        }
      });
      await sleep(1200);
      const pending = Array.from(document.images).filter((i) => !i.complete);
      await Promise.race([
        Promise.all(
          pending.map((i) => new Promise((r) => i.addEventListener('loadend', r, { once: true }))),
        ),
        sleep(8000),
      ]);
    },
    { limit: maxHeight, patience },
  );
}

/** Box of a sub-element in document CSS px. */
export interface SubBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

function readSections(page: Page): Promise<RawSection[]> {
  return page.evaluate(() => {
    const box = (el: Element) => {
      const r = el.getBoundingClientRect();
      return { x: r.left, y: r.top + window.scrollY, w: r.width, h: r.height };
    };
    // Main product sections hold two regions we name separately: the media gallery and the
    // buy box (the column with the add-to-cart form).
    const productSplit = (sec: HTMLElement) => {
      const form = sec.querySelector('form[action*="/cart/add"]');
      if (!form) return null;
      const s = box(sec);
      let buy: Element = form;
      for (let el = form.parentElement; el && el !== sec; el = el.parentElement) {
        const b = box(el);
        if (b.w > s.w * 0.72) break;
        buy = el;
      }
      const buyBox = box(buy);
      let gallery: Element | null = null;
      let best = 0;
      for (const el of Array.from(sec.querySelectorAll('*'))) {
        if (el.contains(buy) || buy.contains(el) || !el.querySelector('img')) continue;
        const b = box(el);
        if (b.w < s.w * 0.3 || b.h < 150 || b.w > s.w * 0.8) continue;
        const sideBySide = b.x + b.w <= buyBox.x + 4 || b.x >= buyBox.x + buyBox.w - 4;
        const stacked = b.y + b.h <= buyBox.y + 4;
        if (!sideBySide && !stacked) continue;
        if (b.w * b.h > best) {
          best = b.w * b.h;
          gallery = el;
        }
      }
      return gallery ? { gallery: box(gallery), buy: buyBox } : { gallery: null, buy: buyBox };
    };
    const visible = (el: Element) => {
      const r = el.getBoundingClientRect();
      return r.width >= 40 && r.height >= 40;
    };
    const features = (sec: HTMLElement) => {
      const links = (re: RegExp) =>
        new Set(
          Array.from(sec.querySelectorAll<HTMLAnchorElement>('a[href]'))
            .map((a) => a.pathname.replace(/\/$/, ''))
            .filter((p) => re.test(p)),
        ).size;
      return {
        products: links(/\/products\/[^/]+$/),
        collections: links(/\/collections\/[^/]+$/),
        images: Array.from(sec.querySelectorAll('img, picture')).filter(
          (i) => !(i.tagName === 'IMG' && i.closest('picture')) && visible(i),
        ).length,
        videos: Array.from(
          sec.querySelectorAll('video, iframe[src*="youtube"], iframe[src*="vimeo"]'),
        ).filter(visible).length,
        email: !!sec.querySelector('input[type="email"], input[name*="email" i]'),
        details: sec.querySelectorAll('details, [aria-expanded]').length,
        text: (sec.innerText || '').replace(/\s+/g, ' ').trim().length,
      };
    };
    const shopify = Array.from(
      document.querySelectorAll<HTMLElement>('[id^="shopify-section-"], .shopify-section'),
    ).filter((el) => !el.parentElement?.closest('[id^="shopify-section-"], .shopify-section'));
    // Hidden or zero-size wrappers must not block the landmark fallback.
    const usefulShopify = shopify.filter((el) => {
      const r = el.getBoundingClientRect();
      return r.width >= 40 && r.height >= 40;
    });

    const landmarks = () => {
      const out: HTMLElement[] = [];
      const seen = new Set<HTMLElement>();
      const add = (el: Element | null | undefined) => {
        if (!el || !(el instanceof HTMLElement) || seen.has(el)) return;
        if ([...seen].some((s) => s.contains(el))) return;
        const tag = el.tagName;
        if (['SCRIPT', 'STYLE', 'NOSCRIPT', 'LINK', 'META', 'TEMPLATE'].includes(tag)) return;
        const r = el.getBoundingClientRect();
        if (r.width < 40 || r.height < 40) return;
        const st = getComputedStyle(el);
        if (st.display === 'none' || st.visibility === 'hidden' || st.opacity === '0') return;
        if (st.position === 'fixed' && r.height < window.innerHeight * 0.45) return;
        // Don't nest a later parent over an already-added child.
        for (const s of [...seen]) {
          if (el.contains(s)) return;
        }
        seen.add(el);
        out.push(el);
      };
      add(
        document.querySelector(
          'header, [role="banner"], .site-header, #header, #shopify-section-header, [id*="announcement" i]',
        ),
      );
      const main = document.querySelector(
        'main, [role="main"], #MainContent, #main, #main-content, .main-content, #PageContainer, #page-content',
      );
      if (main) {
        const useful = Array.from(main.children).filter((c): c is HTMLElement => {
          if (!(c instanceof HTMLElement)) return false;
          if (['SCRIPT', 'STYLE', 'NOSCRIPT', 'LINK', 'META', 'TEMPLATE'].includes(c.tagName))
            return false;
          const r = c.getBoundingClientRect();
          return r.width >= 40 && r.height >= 40;
        });
        if (useful.length) useful.forEach(add);
        else add(main);
      } else {
        document
          .querySelectorAll('body > section, #PageContainer > section, #MainContent > section')
          .forEach(add);
      }
      add(
        document.querySelector(
          'footer, [role="contentinfo"], .site-footer, #footer, #shopify-section-footer',
        ),
      );
      return out;
    };

    const handleFor = (el: HTMLElement, i: number) => {
      const id = (el.id || '').toLowerCase();
      const cls = String(el.className || '').toLowerCase();
      const tag = el.tagName.toLowerCase();
      const role = (el.getAttribute('role') || '').toLowerCase();
      const blob = `${id} ${cls} ${tag} ${role}`;
      if (/announce/.test(blob)) return 'announcement-bar';
      if (tag === 'header' || role === 'banner' || /(^|[-_\s])header($|[-_\s])/.test(blob))
        return 'header';
      if (tag === 'footer' || role === 'contentinfo' || /footer/.test(blob)) return 'footer';
      if (/hero|masthead|slideshow|banner/.test(blob)) return 'hero';
      if (/newsletter|subscribe|signup|sign-up/.test(blob)) return 'newsletter';
      if (/review|testimonial/.test(blob)) return 'reviews';
      if (/product-grid|featured-collection|featured-product/.test(blob))
        return 'featured-collection';
      if (/collection-list|collections/.test(blob)) return 'collection-list';
      if (/faq|accordion/.test(blob)) return 'faq';
      return `block-${i}`;
    };

    const els = usefulShopify.length ? usefulShopify : landmarks();
    return els.map((el, i) => {
      const r = el.getBoundingClientRect();
      const handle = handleFor(el, i);
      const isHeader = handle === 'header' || handle === 'announcement-bar';
      const isFooter = handle === 'footer';
      const id =
        el.id && el.id.startsWith('shopify-section-')
          ? el.id
          : `shopify-section-${isHeader || isFooter ? 'sections' : 'template'}--dom__${handle}`;
      const groupClass = isHeader
        ? ' shopify-section-group-header-group'
        : isFooter
          ? ' shopify-section-group-footer-group'
          : '';
      return {
        id,
        className: `${el.className}${groupClass}`,
        y: r.top + window.scrollY,
        height: r.height,
        appBlocks: Array.from(el.querySelectorAll('.shopify-app-block[id]')).map((b) => b.id),
        split: productSplit(el),
        features: features(el),
      };
    });
  });
}

export type CapturePageType = 'home' | 'collection' | 'product' | 'cart';

export interface DiscoveredPages {
  collection: string | null;
  product: string | null;
}

/** Finds a collection and a product page from the home page links (main content first). */
export async function discoverPages(browser: Browser, homeUrl: string): Promise<DiscoveredPages> {
  const context = await browser.newContext({
    ...DEVICE_PROFILES.desktop.context,
    viewport: DEVICE_PROFILES.desktop.viewport,
    serviceWorkers: 'block',
  });
  try {
    const page = await context.newPage();
    await page.goto(homeUrl, { waitUntil: 'domcontentloaded', timeout: 60_000 });
    await page.waitForTimeout(2500);
    const found = await page.evaluate(() => {
      const skip = new Set(['all', 'frontpage', 'vendors', 'types', 'sale', 'gift-card']);
      const pick = (re: RegExp) => {
        const anchors = [
          ...Array.from(document.querySelectorAll<HTMLAnchorElement>('main a[href]')),
          ...Array.from(document.querySelectorAll<HTMLAnchorElement>('a[href]')),
        ];
        for (const a of anchors) {
          if (a.origin !== location.origin) continue;
          const m = re.exec(a.pathname);
          if (m && !skip.has(m[1] ?? '')) return a.origin + a.pathname;
        }
        return null;
      };
      return {
        collection: pick(/^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?collections\/([^/]+)\/?$/),
        product: pick(
          /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(?:collections\/[^/]+\/)?products\/([^/]+)\/?$/,
        ),
      };
    });
    if (!found.product) {
      // Storefront JSON every Shopify store serves: the newest product.
      const handle = await page.evaluate(async () => {
        const r = await fetch('/products.json?limit=1').catch(() => null);
        const j = r && r.ok ? ((await r.json()) as { products?: Array<{ handle: string }> }) : null;
        return j?.products?.[0]?.handle ?? null;
      });
      if (handle) found.product = new URL(`/products/${handle}`, page.url()).href;
    }
    return {
      collection: found.collection ?? new URL('/collections/all', page.url()).href,
      product: found.product,
    };
  } finally {
    await context.close();
  }
}

/**
 * Viewport-by-viewport capture, stitched by the caller: for sites that only draw content while
 * it is in the real viewport (scroll-driven reveals), where a one-shot full-page capture comes
 * out partly blank. Fixed and sticky elements are hidden after the first tile so the header
 * is not repeated down the page.
 */
async function captureTiles(page: Page, height: number, profile: DeviceProfile) {
  const tiles: Array<{ y: number; png: Buffer }> = [];
  const vh = profile.viewport.height;
  const maxTiles = Math.ceil(height / vh) + 2;
  let y = 0;
  let last = -1;
  while (y < height && tiles.length < maxTiles) {
    const actual = await page.evaluate(async (target) => {
      window.scrollTo(0, target);
      const waiting = () =>
        Array.from(document.images).some((img) => {
          const r = img.getBoundingClientRect();
          const inView = r.width > 40 && r.height > 40 && r.bottom > 0 && r.top < innerHeight;
          return inView && !(img.complete && img.naturalWidth > 0);
        });
      for (let waited = 0; waited < 1050 || (waiting() && waited < 4000); waited += 150)
        await new Promise((r) => setTimeout(r, 150));
      return Math.round(window.scrollY);
    }, y);
    if (actual <= last) break; // the page cannot scroll further
    last = actual;
    const png = await page.screenshot({
      type: 'png',
      animations: 'disabled',
      caret: 'hide',
      timeout: 30_000,
    });
    tiles.push({ y: actual, png });
    if (tiles.length === 1)
      await page.evaluate(() => {
        for (const el of Array.from(document.body.querySelectorAll<HTMLElement>('*'))) {
          const p = getComputedStyle(el).position;
          if (p === 'fixed' || p === 'sticky')
            el.style.setProperty('visibility', 'hidden', 'important');
        }
      });
    if (actual + vh >= height) break; // reached the bottom of the capture
    y = actual + vh;
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  return tiles;
}

export async function capturePage(
  browser: Browser,
  url: string,
  device: CaptureDevice,
  opts: { pageType?: CapturePageType; stitch?: boolean; productUrl?: string | null } = {},
): Promise<PageCapture> {
  const profile = DEVICE_PROFILES[device];
  const context = await browser.newContext({
    ...profile.context,
    viewport: profile.viewport,
    deviceScaleFactor: profile.deviceScaleFactor,
    locale: 'en-US',
    // Not 'reduce': some themes then never reveal their slideshow. Scrolling triggers the
    // scroll animations instead.
    reducedMotion: 'no-preference',
    serviceWorkers: 'block',
  });
  try {
    const page = await context.newPage();
    // Cart pages are not captured: filling a cart needs POST /cart/add.js, which Shopify's
    // robots.txt disallows (owner decision, docs/HANDOFF.md).
    if (opts.pageType === 'cart') throw new CaptureError('empty', 'cart captures are disabled');
    const res = await page.goto(url, { waitUntil: 'load', timeout: 60_000 }).catch(async (e) => {
      // Pages with endless trackers never fire `load`; the DOM is enough to go on.
      if (!String(e).includes('Timeout')) throw e;
      return null;
    });
    if (res && res.status() >= 400) throw new CaptureError('http', `HTTP ${res.status()}`);
    await page.waitForTimeout(2500);

    const probe = await page.evaluate(() => ({
      shopify: typeof (window as unknown as { Shopify?: unknown }).Shopify === 'object',
      password: location.pathname.startsWith('/password'),
      title: document.title,
    }));
    if (/just a moment|attention required|access denied|verify you are human/i.test(probe.title))
      throw new CaptureError('challenge', `bot check: "${probe.title}"`);
    if (probe.password) throw new CaptureError('password', 'store is password protected');
    if (!probe.shopify) throw new CaptureError('not-shopify', 'no window.Shopify on the page');

    await dismissOverlays(page);
    await openInnerScroller(page);
    await page.waitForTimeout(800);
    // Take the first viewport now, before the lazy-scroll pass. Slideshows, hero videos, and
    // background images often go blank once the page has been scrolled to the bottom and back.
    const firstFold = await page.screenshot({
      fullPage: false,
      animations: 'allow',
      caret: 'hide',
      type: 'png',
      timeout: 60_000,
    });
    await loadLazyContent(page, profile.maxHeight);
    await page.waitForTimeout(1500);
    await dismissOverlays(page); // popups that open on scroll or after a delay
    await page.waitForTimeout(2500);
    await dismissOverlays(page); // consent tools that mount late (seen ~6 s after load)

    const fullHeight = await page.evaluate(() => document.documentElement.scrollHeight);
    if (fullHeight < 300) throw new CaptureError('empty', `page is ${fullHeight}px tall`);
    const height = Math.min(fullHeight, profile.maxHeight);
    const sections = await readSections(page);
    const onePicture = async () =>
      compositeFirstFold(
        await page.screenshot({
          fullPage: true,
          clip: { x: 0, y: 0, width: profile.viewport.width, height },
          // 'disabled' freezes CSS slideshows at opacity 0, so first folds go blank.
          animations: 'allow',
          caret: 'hide',
          type: 'png',
          timeout: 60_000,
        }),
        firstFold,
      );
    let shot: { png?: Buffer; tiles?: Array<{ y: number; png: Buffer }> } = {};
    if (!opts.stitch) {
      // A band of nearly a screen is a section that never drew. Try once more, slower; when that
      // does not help either, the caller takes the page screen by screen (`stitch`).
      const limit = profile.viewport.height * 0.85;
      let png = await onePicture();
      let blank = await measureBlank(png, profile.viewport.width);
      if (blank.band > limit) {
        await loadLazyContent(page, profile.maxHeight, 2);
        await dismissOverlays(page);
        const second = await onePicture();
        const again = await measureBlank(second, profile.viewport.width);
        if (again.band < blank.band) [png, blank] = [second, again];
        if (blank.band > limit)
          throw new CaptureError(
            'half-loaded',
            `${blank.band}px blank from ${blank.start}px down (page ${height}px)`,
          );
      }
      shot = { png };
    } else {
      shot = { tiles: await captureTiles(page, height, profile) };
    }
    return {
      url: page.url(),
      ...shot,
      width: profile.viewport.width,
      height,
      fullHeight,
      truncated: fullHeight > height,
      deviceScaleFactor: profile.deviceScaleFactor,
      viewportHeight: profile.viewport.height,
      sections,
      title: probe.title,
    };
  } finally {
    await context.close();
  }
}
