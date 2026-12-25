/**
 * Made-up stores for working on the theme detector without the network, and the page fixtures of
 * its unit tests. Each lives at <name>.detector-demo.com and shows one answer or one failure.
 * Never part of a production build (worker.ts imports it in dev only).
 */
import { compileRules, type CompiledRules } from '../crawl/html-detect.ts';

const ZONE = 'detector-demo.com';

const themeLine = (theme: Record<string, unknown>) =>
  `Shopify.theme = ${JSON.stringify({ ...theme, id: 1, role: 'main' })};Shopify.theme.handle = "null";`;

/** A storefront the way Shopify prints one: globals in the head, app scripts, app blocks. */
export const storefront = (theme: Record<string, unknown> | null, body = '') => `<!doctype html>
<html class="no-js" lang="en">
<head><meta charset="utf-8"><title>Demo store</title>
<link rel="preconnect" href="https://cdn.shopify.com" crossorigin>
<link href="//demo.${ZONE}/cdn/shop/t/12/assets/base.css?v=1" rel="stylesheet" type="text/css" media="all">
<script>window.performance && window.performance.mark && window.performance.mark('shopify.content_for_header.start');</script>
<script id="shopify-features" type="application/json">{"accessToken":"demo","captcha":true}</script>
<script>var Shopify = Shopify || {};
Shopify.shop = "demo.myshopify.com";
Shopify.locale = "en";
Shopify.currency = {"active":"USD","rate":"1.0"};
Shopify.country = "US";
${theme ? themeLine(theme) : ''}
Shopify.cdnHost = "demo.${ZONE}/cdn";</script>
</head><body>${body}</body></html>`;

export const APP_MARKUP = `
<script>(function() { function asyncLoad() { var urls = ["https:\\/\\/static.klaviyo.com\\/onsite\\/js\\/klaviyo.js?company_id=X\\u0026shop=demo.myshopify.com","https:\\/\\/widgets.example.com\\/a.js"]; for (var i = 0; i < urls.length; i++) {} } })();</script>
<!-- BEGIN app block: shopify://apps/judgeme/blocks/preview_badge/0199 -->
<div class="jdgm-widget"></div><!-- END app block -->
<script src="https://cdn.shopify.com/extensions/0199/gorgias-31/assets/chat.js" defer></script>
<script async src="https://static.rechargecdn.com/assets/storefront/recharge-client.js"></script>`;

/** A few rules in the crawler's own format, naming apps by addresses anyone can see. */
export const demoRules = (): CompiledRules =>
  compileRules({
    version: 'demo',
    apps: {
      klaviyo: { d: ['static.klaviyo.com'] },
      judgeme: { h: ['judgeme'] },
      helpdesk: { a: ['gorgias'] },
      recharge: { d: ['static.rechargecdn.com'] },
      onetrust: { d: ['cdn.cookielaw.org'] },
    },
    themes: { '855': 'Prestige', '887': 'Dawn', '714': 'Focal' },
  });

export const PAGES = {
  dawn: storefront(
    { name: 'Dawn', schema_name: 'Dawn', schema_version: '15.2.0', theme_store_id: 887 },
    `${APP_MARKUP}<script src="https://cdn.cookielaw.org/scripttemplates/otSDKStub.js"></script>`,
  ),
  renamed: storefront(
    {
      name: '[Production] BFCM 11/26; live',
      schema_name: 'Prestige',
      schema_version: '10.5.1',
      theme_store_id: null,
    },
    APP_MARKUP,
  ),
  focal: storefront({
    name: 'Focal',
    schema_name: 'Focal',
    schema_version: '12.1.0',
    theme_store_id: 714,
  }),
  custom: storefront(
    { name: 'thread/main | BOGO', schema_name: null, schema_version: null, theme_store_id: null },
    APP_MARKUP,
  ),
  own: storefront({
    name: 'own 3.0',
    schema_name: 'Own Theme',
    schema_version: '3.0.1',
    theme_store_id: null,
  }),
  hydrogen: `<!doctype html><html lang="en"><head><title>Demo</title>
<link rel="stylesheet" href="https://cdn.shopify.com/oxygen-v2/1/2/3/4/assets/app.css"></head><body>
<script type="module" src="https://cdn.shopify.com/oxygen-v2/1/2/3/4/assets/entry.js"></script>
<script src="https://static.klaviyo.com/onsite/js/klaviyo.js"></script></body></html>`,
  headless: `<!doctype html><html lang="en"><head><title>Demo</title></head><body>
<img src="https://cdn.shopify.com/s/files/1/0001/files/hero.jpg" alt=""><script src="/_next/static/chunks/main.js"></script></body></html>`,
  woo: `<!doctype html><html lang="en"><head><title>Demo</title>
<link rel="stylesheet" href="/wp-content/plugins/woocommerce/assets/css/woocommerce.css"></head><body></body></html>`,
  plain:
    '<!doctype html><html lang="en"><head><title>Hello</title></head><body>Hello</body></html>',
  challenge:
    '<!doctype html><html lang="en"><head><title>Just a moment...</title></head><body></body></html>',
} as const;

export const htmlResponse = (html: string, headers: Record<string, string> = {}) =>
  new Response(html, {
    headers: { 'Content-Type': 'text/html; charset=utf-8', ...headers },
  });
const redirect = (to: string) => new Response(null, { status: 302, headers: { Location: to } });

type Demo = (path: string, init: RequestInit | undefined) => Response | Promise<Response>;
const page = (html: string) => () => htmlResponse(html);
const never: Demo = (_path, init) =>
  new Promise((_, reject) => {
    init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
  });

const STORES: Record<string, Demo> = {
  dawn: page(PAGES.dawn),
  renamed: page(PAGES.renamed),
  focal: page(PAGES.focal),
  custom: page(PAGES.custom),
  own: page(PAGES.own),
  hydrogen: page(PAGES.hydrogen),
  headless: page(PAGES.headless),
  password: (path) => (path === '/' ? redirect('/password') : htmlResponse(PAGES.dawn)),
  woo: page(PAGES.woo),
  plain: page(PAGES.plain),
  challenge: page(PAGES.challenge),
  forbidden: () => new Response('no', { status: 403 }),
  broken: () => new Response('no', { status: 404 }),
  down: () => Promise.reject(new TypeError('fetch failed')),
  private: () => redirect('http://192.168.0.1/'),
  loop: () => redirect('/again'),
  file: () => new Response('%PDF', { headers: { 'Content-Type': 'application/pdf' } }),
  slow: never,
  robots: page(PAGES.dawn),
};

/** `fetch`, except that *.detector-demo.com answers from this file. */
export function withDemoStores(real: typeof fetch): typeof fetch {
  return async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (!url.hostname.endsWith(`.${ZONE}`)) return real(input, init);
    const name = url.hostname.split('.')[0]!;
    if (url.pathname === '/robots.txt')
      return new Response(
        name === 'robots' ? 'User-agent: *\nDisallow: /' : 'User-agent: *\nDisallow: /admin',
      );
    const store = STORES[name];
    if (!store) throw new TypeError('fetch failed');
    return store(url.pathname, init);
  };
}
