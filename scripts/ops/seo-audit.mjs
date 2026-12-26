#!/usr/bin/env node
/**
 * Technical and on-page SEO audit of a running site. Pages come from the sitemaps, plus the
 * filtered, paginated, redirect and error URLs listed below. One request at a time.
 *
 *   node scripts/ops/seo-audit.mjs                                   # local dev server, a sample
 *   node scripts/ops/seo-audit.mjs --per-type 40                     # more of each page type
 *   node scripts/ops/seo-audit.mjs --all --base https://example.com  # every indexed URL
 *   node scripts/ops/seo-audit.mjs --depth                           # clicks from home, too
 *
 * Options: --out <file.json> (every fact), --no-links, --only <text in the path>, --verbose.
 * Exit code 1 when an error is found. Warnings are things to look at, not failures.
 */
import { writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';

const { values: opt } = parseArgs({
  options: {
    base: { type: 'string', default: 'http://127.0.0.1:4321' },
    'per-type': { type: 'string', default: '12' },
    all: { type: 'boolean', default: false },
    depth: { type: 'boolean', default: false },
    out: { type: 'string' },
    only: { type: 'string' },
    'no-links': { type: 'boolean', default: false },
    verbose: { type: 'boolean', default: false },
  },
});
const base = opt.base.replace(/\/$/, '');
const perType = opt.all ? Infinity : Number(opt['per-type']);

// ---- What to check beyond the sitemaps ------------------------------------------------
/** [path, expected canonical path] of near-duplicate views: must be noindex and canonical. */
const VARIANTS = [
  ['/stores?category=apparel', '/stores'],
  ['/stores?theme=dawn', '/stores'],
  ['/stores?sort=rank', '/stores'],
  ['/stores/youngla.com?page=product&device=mobile', '/stores/youngla.com'],
  ['/themes?price=free', '/themes'],
  ['/themes?sort=price', '/themes'],
  ['/themes/dawn/stores?sells=apparel', '/themes/dawn/stores'],
  ['/apps?category=reviews', '/apps'],
  ['/apps?sort=rating', '/apps'],
  ['/apps/klaviyo?device=mobile', '/apps/klaviyo'],
  ['/apps/klaviyo/stores?sells=pets', '/apps/klaviyo/stores'],
  ['/apps/categories/reviews?free=1', '/apps/categories/reviews'],
  ['/sections?theme=dawn', '/sections'],
  ['/sections/hero?device=mobile', '/sections/hero'],
  ['/compare?kind=app', '/compare'],
  ['/theme-finder?sells=apparel', '/theme-finder'],
  ['/theme-detector?url=youngla.com', '/theme-detector'],
  ['/search?q=dawn', '/search'],
];
/** Tracking parameters must not change what is indexed. */
const TRACKED = [
  ['/?utm_source=x', '/'],
  ['/themes/dawn?utm_source=x', '/themes/dawn'],
  ['/apps/klaviyo?utm_source=x', '/apps/klaviyo'],
];
/** Old or odd addresses: [path, expected target]. */
const REDIRECTS = [
  ['/stores/YoungLA.com', '/stores/youngla.com'],
  ['/stores/www.youngla.com', '/stores/youngla.com'],
  ['/themes/Dawn', '/themes/dawn'],
  ['/apps/Klaviyo', '/apps/klaviyo'],
  ['/apps/categories/Reviews', '/apps/categories/reviews'],
  ['/themes/for/Jewelry', '/themes/for/jewelry'],
  ['/apps/for/Beauty', '/apps/for/beauty'],
  ['/apps/Klaviyo/stores', '/apps/klaviyo/stores'],
  ['/stores/category/Apparel', '/stores/category/apparel'],
  ['/sections/Hero', '/sections/hero'],
  ['/compare/Judgeme-vs-Yotpo', '/compare/judgeme-vs-yotpo'],
  ['/compare/yotpo-vs-judgeme', '/compare/judgeme-vs-yotpo'],
  ['/alternatives/Klaviyo', '/alternatives/klaviyo'],
  ['/teardowns/YoungLA', '/teardowns/youngla'],
  ['/about/', '/about'],
  ['/stores/youngla.com/', '/stores/youngla.com'],
];
const MISSING = [
  '/nope',
  '/stores/not-a-listed-store.com',
  '/stores/category/nope',
  '/themes/nope',
  '/themes/nope/stores',
  '/themes/for/nope',
  '/apps/nope',
  '/apps/categories/nope',
  '/apps/for/nope',
  '/apps/nope/stores',
  '/sections/nope',
  '/sections/hero/99999999',
  '/compare/nope-vs-nope',
  '/alternatives/nope',
  '/teardowns/nope',
  '/guides/nope',
];
const NOINDEX_PAGES = ['/search', '/saved', '/sign-in', '/design-system'];

// ---- Fetching and a small HTML reader -------------------------------------------------
const cache = new Map();
async function get(path, method = 'GET') {
  const key = `${method} ${path}`;
  if (cache.has(key)) return cache.get(key);
  let out;
  for (let attempt = 0; ; attempt++) {
    try {
      const t = Date.now();
      const res = await fetch(base + path, { method, redirect: 'manual' });
      const type = res.headers.get('content-type') ?? '';
      const body = /text|xml|json|manifest/.test(type) ? await res.text() : '';
      if (!body) await res.body?.cancel?.();
      out = {
        status: res.status,
        location: res.headers.get('location'),
        robots: res.headers.get('x-robots-tag'),
        cache: res.headers.get('cache-control'),
        type,
        body,
        ms: Date.now() - t,
      };
      if (out.status < 500 || attempt >= 2) break;
    } catch (e) {
      out = { status: 0, body: '', type: '', error: String(e.cause?.code ?? e.message) };
      if (attempt >= 4) break;
    }
    await new Promise((r) => setTimeout(r, 4000));
  }
  // Keep the links of a page, not its HTML: a full crawl would not fit in memory.
  if (/html/.test(out.type)) {
    out.links = [
      ...new Set(
        [...out.body.matchAll(/<a\b([^>]*)>/g)]
          .map((m) => attrs(m[1]))
          .filter((a) => a.href?.startsWith('/') && !/\bnofollow\b/.test(a.rel ?? ''))
          .map((a) => a.href.split('#')[0]),
      ),
    ];
    cache.set(key, { ...out, body: '' });
  } else cache.set(key, out);
  return out;
}
/** Addresses that are not pages, or that robots.txt keeps crawlers out of. */
const NOT_A_PAGE = /^\/(go|api|auth|admin|account|media)\b/;

const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" };
const decode = (s) =>
  s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, n) =>
    n in NAMED
      ? NAMED[n]
      : n[0] === '#'
        ? String.fromCodePoint(/^#x/i.test(n) ? parseInt(n.slice(2), 16) : Number(n.slice(1)))
        : m,
  );
const text = (html) =>
  decode(html.replace(/<!--[\s\S]*?-->/g, '').replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
function attrs(tag) {
  const out = {};
  for (const m of tag.matchAll(/([^\s=<>"'/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g))
    out[m[1].toLowerCase()] = decode(m[2] ?? m[3] ?? m[4] ?? '');
  return out;
}
const tags = (html, name) =>
  [...html.matchAll(new RegExp(`<${name}\\b([^>]*)>`, 'gi'))].map((m) => attrs(m[1]));

function read(path, res) {
  const html = res.body;
  const head = /<head[^>]*>([\s\S]*?)<\/head>/i.exec(html)?.[1] ?? '';
  const ld = [...html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)];
  const clean = html
    .replace(/<script\b[\s\S]*?<\/script>/gi, '')
    .replace(/<style\b[\s\S]*?<\/style>/gi, '')
    .replace(/<template\b[\s\S]*?<\/template>/gi, '')
    .replace(/<noscript\b[\s\S]*?<\/noscript>/gi, '');
  const main = /<main\b[^>]*>([\s\S]*)<\/main>/i.exec(clean)?.[1] ?? '';
  const metas = tags(head, 'meta');
  const meta = (k) => metas.find((m) => m.name === k || m.property === k)?.content;
  const links = tags(head, 'link');
  const anchors = [...clean.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)].map((m) => {
    const a = attrs(m[1]);
    const alt = tags(m[2], 'img').map((i) => i.alt ?? '');
    return { ...a, text: a['aria-label'] || text(m[2]) || alt.join(' ').trim() };
  });
  const mainAnchors = [...main.matchAll(/<a\b([^>]*)>/gi)].map((m) => attrs(m[1]));
  return {
    path,
    status: res.status,
    ms: res.ms,
    kb: Math.round(
      Buffer.byteLength(html.replace(/<style data-vite[\s\S]*?<\/style>/g, '')) / 1024,
    ),
    title: text(/<title>([\s\S]*?)<\/title>/i.exec(head)?.[1] ?? ''),
    description: meta('description') ?? '',
    canonical: links.filter((l) => l.rel === 'canonical').map((l) => l.href),
    hreflang: links.filter((l) => l.hreflang).length,
    robots: [meta('robots'), res.robots].filter(Boolean).join(', '),
    og: Object.fromEntries(
      [
        'og:title',
        'og:description',
        'og:url',
        'og:type',
        'og:image',
        'og:image:alt',
        'twitter:card',
      ].map((k) => [k, meta(k)]),
    ),
    h1: [...clean.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)].map((m) => text(m[1])),
    headings: [...main.matchAll(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi)].map((m) => [
      Number(m[1]),
      text(m[2]).slice(0, 80),
    ]),
    crumbs: [
      ...(/<nav[^>]*aria-label="Breadcrumb"[\s\S]*?<\/nav>/i.exec(main)?.[0] ?? '').matchAll(
        /<li\b[^>]*>([\s\S]*?)<\/li>/g,
      ),
    ].map((m) => text(m[1])),
    ld: ld.map((m) => {
      try {
        return JSON.parse(m[1]);
      } catch (e) {
        return { error: String(e.message) };
      }
    }),
    ldBreakout: ld.some((m) => m[1].includes('<')),
    imgs: tags(clean, 'img'),
    preloads: links.filter((l) => l.rel === 'preload').map((l) => l.href),
    thirdParty: [...tags(html, 'script'), ...links.filter((l) => l.rel === 'stylesheet')]
      .map((t) => t.src ?? t.href)
      .filter((u) => u && /^(https?:)?\/\//.test(u)),
    anchors,
    mainLinks: new Set(mainAnchors.map((a) => a.href).filter((h) => h?.startsWith('/'))).size,
    words: text(main).split(' ').filter(Boolean).length,
    ids: [...clean.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]),
  };
}

// ---- JSON-LD: the properties Google asks for, and the ones that must not be there -----
const REQUIRED = {
  Organization: ['name', 'url'],
  WebSite: ['name', 'url'],
  BreadcrumbList: ['itemListElement'],
  ItemList: ['itemListElement'],
  Article: ['headline', 'datePublished', 'dateModified', 'image', 'author'],
  SoftwareApplication: ['name', 'applicationCategory', 'operatingSystem'],
  WebApplication: ['name', 'url', 'applicationCategory', 'offers'],
  FAQPage: ['mainEntity'],
  WebPage: ['name', 'url'],
  CollectionPage: ['name', 'url'],
  AboutPage: ['name', 'url'],
  WebAPI: ['name', 'description'],
  Dataset: ['name', 'description'],
};
const nodesOf = (item) => (Array.isArray(item['@graph']) ? item['@graph'] : [item]);
const typesOf = (n) => [n['@type']].flat().filter(Boolean);
function walkNodes(v, visit) {
  if (Array.isArray(v)) v.forEach((x) => walkNodes(x, visit));
  else if (v && typeof v === 'object') {
    if (v['@type']) visit(v);
    Object.values(v).forEach((x) => walkNodes(x, visit));
  }
}
function checkLd(p, problem) {
  const seen = [];
  for (const item of p.ld) {
    if (item.error) problem('error', `JSON-LD does not parse: ${item.error}`);
    else if (item['@context'] !== 'https://schema.org')
      problem('error', 'JSON-LD without @context');
    if (item.error) continue;
    for (const n of nodesOf(item)) {
      seen.push(...typesOf(n));
      for (const t of typesOf(n))
        for (const k of REQUIRED[t] ?? [])
          if (
            n[k] === undefined ||
            n[k] === null ||
            n[k] === '' ||
            (Array.isArray(n[k]) && !n[k].length)
          )
            problem('error', `JSON-LD ${t} has no ${k}`);
    }
    walkNodes(item, (n) => {
      if (typesOf(n).includes('AggregateRating')) problem('error', 'JSON-LD AggregateRating');
      for (const [k, v] of Object.entries(n)) {
        if (v === null || v === '') problem('error', `JSON-LD ${typesOf(n)} ${k} is empty`);
        if (/^(url|item|image|logo|target|urlTemplate|@id)$/.test(k) && typeof v === 'string')
          if (!/^https?:\/\//.test(v)) problem('error', `JSON-LD ${k} is not absolute: ${v}`);
      }
      if (typesOf(n).includes('ItemList') || typesOf(n).includes('BreadcrumbList'))
        (n.itemListElement ?? []).forEach((li, i) => {
          if (li.position !== i + (n.itemListElement[0].position ?? 1))
            problem('error', `JSON-LD ${n['@type']} positions are off`);
          if (
            !li.item &&
            !li.url &&
            !(n['@type'] === 'BreadcrumbList' && i === n.itemListElement.length - 1)
          )
            problem('error', `JSON-LD ${n['@type']} item ${i + 1} has no address`);
        });
    });
  }
  if (p.ldBreakout) problem('error', 'JSON-LD contains a raw "<"');
  return seen;
}

// ---- Collect the pages ----------------------------------------------------------------
const locs = (xml) => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => decode(m[1]));
const kind = (path) => {
  const p = path.split('?')[0].split('/').filter(Boolean);
  if (p.length < 2) return 'index';
  if (p[1] === 'category' || p[1] === 'categories' || p[1] === 'for')
    return p.length > 2 ? `${p[0]}/${p[1]}` : 'index';
  return p.length > 2 ? `${p[0]}/*/${p[2]}` : p[0];
};
const findings = [];
const add = (level, path, message) => findings.push({ level, path, message });

const robots = await get('/robots.txt');
if (robots.status !== 200) add('error', '/robots.txt', `status ${robots.status}`);
const mapUrl = /^Sitemap:\s*(\S+)/m.exec(robots.body)?.[1];
if (!mapUrl) add('error', '/robots.txt', 'no Sitemap line');
const sitemapIndex = await get('/sitemap.xml');
const site = mapUrl ? new URL(mapUrl).origin : base;
const sitemapPaths = new Map();
for (const child of locs(sitemapIndex.body)) {
  const path = new URL(child).pathname;
  const res = await get(path);
  if (res.status !== 200) add('error', path, `sitemap status ${res.status}`);
  for (const u of locs(res.body)) {
    const url = new URL(u);
    if (url.origin !== site) add('error', path, `other origin in sitemap: ${u}`);
    if (url.search) add('error', path, `query in sitemap: ${u}`);
    if (sitemapPaths.has(url.pathname)) add('error', path, `listed twice: ${url.pathname}`);
    sitemapPaths.set(url.pathname, path);
  }
  const mb = Buffer.byteLength(res.body) / 1e6;
  if (mb > 45 || locs(res.body).length > 45000) add('error', path, 'sitemap close to the limits');
}
const groups = new Map();
for (const p of sitemapPaths.keys()) groups.set(kind(p), [...(groups.get(kind(p)) ?? []), p]);
/** Small groups in full, large ones spread evenly from first to last. */
const FULL = new Set([
  'index',
  'stores/category',
  'themes',
  'guides',
  'teardowns',
  'apps/categories',
  'themes/for',
  'apps/for',
]);
const pick = (g, xs) =>
  FULL.has(g) || xs.length <= perType
    ? xs
    : Array.from(
        { length: perType },
        (_, i) => xs[Math.round((i * (xs.length - 1)) / (perType - 1))],
      );
const wanted = [
  ...[...groups].flatMap(([g, xs]) => pick(g, xs).map((p) => ({ path: p, expect: 'index' }))),
  ...VARIANTS.map(([path, canonical]) => ({ path, canonical, expect: 'variant' })),
  ...TRACKED.map(([path, canonical]) => ({ path, canonical, expect: 'index' })),
  ...NOINDEX_PAGES.map((path) => ({ path, expect: 'noindex' })),
].filter((w) => !opt.only || w.path.includes(opt.only));

/** robots.txt as Google reads it: the longest matching rule wins, Allow on a tie. */
const rules = [];
let ours = false;
let naming = false;
for (const line of robots.body.split('\n').map((l) => l.replace(/#.*/, '').trim())) {
  const [, field, value] = /^([\w-]+)\s*:\s*(.*)$/.exec(line) ?? [];
  if (!field) continue;
  if (/^user-agent$/i.test(field)) {
    ours = value === '*' || (naming && ours);
    naming = true;
    continue;
  }
  naming = false;
  if (!ours || !value || !/^(dis)?allow$/i.test(field)) continue;
  const re = value
    .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
    .replace(/\*/g, '.*')
    .replace(/\\\$$/, '$');
  rules.push({ allow: /^allow$/i.test(field), length: value.length, re: new RegExp(`^${re}`) });
}
const crawlable = (path) =>
  rules
    .filter((r) => r.re.test(path))
    .sort((a, b) => b.length - a.length || Number(b.allow) - Number(a.allow))[0]?.allow ?? true;
for (const p of sitemapPaths.keys())
  if (!crawlable(p)) add('error', p, 'in the sitemap, but blocked by robots.txt');
for (const p of ['/admin', '/account', '/api/v1/meta', '/go/1', '/theme-detector?url=x.com'])
  if (crawlable(p)) add('error', p, 'not blocked by robots.txt');

// ---- Page checks ----------------------------------------------------------------------
const pages = [];
const home = await (await fetch(base + '/')).text();
const brand = home.match(/property="og:site_name" content="([^"]+)"/)?.[1] ?? '';
const bare = (t) => t.replace(new RegExp(`(?: \\| |: )?${brand}.*$`), '');
for (const w of wanted) {
  const res = await get(w.path);
  if (res.status !== 200) {
    add('error', w.path, `status ${res.status}${res.location ? ` to ${res.location}` : ''}`);
    continue;
  }
  const p = { ...read(w.path, res), expect: w.expect };
  pages.push(p);
  const problem = (level, message) => add(level, w.path, message);
  const indexed = w.expect === 'index';
  const noindex = /noindex/.test(p.robots);
  if (indexed && noindex) problem('error', 'noindex, but it is in the sitemap');
  if (!indexed && !noindex) problem('error', 'should be noindex');
  if (noindex && /nofollow/.test(p.robots)) problem('warn', 'nofollow');
  const want = site + (w.canonical ?? w.path.split('?')[0]);
  if (p.canonical.length !== 1) problem('error', `${p.canonical.length} canonical links`);
  else if (new URL(p.canonical[0]).href !== new URL(want).href)
    problem('error', `canonical ${p.canonical[0]}, wanted ${want}`);
  if (p.hreflang) problem('warn', 'hreflang on a one-language site');
  if (!p.title) problem('error', 'no title');
  if (p.h1.length !== 1) problem('error', `${p.h1.length} h1`);
  // Shopify's own apps keep their official names (docs/LAUNCH.md, step 1).
  if (p.h1.some((h) => /shopify/i.test(h.replace(/Shopify (?:Inbox|Forms)/g, ''))))
    problem('error', `h1 names Shopify: ${p.h1[0]}`);
  if (/\bundefined\b|\bNaN\b|\[object|\bnull\b/.test(`${p.title} ${p.description} ${p.h1[0]}`))
    problem('error', 'broken value in title, description or h1');
  if (indexed) {
    const t = bare(p.title);
    if (t.length > 60) problem('warn', `title is ${t.length} characters: ${t}`);
    if (p.title.length > 70) problem('warn', `title with brand is ${p.title.length}: ${p.title}`);
    if (t.length < 15 && w.path !== '/') problem('warn', `short title: ${t}`);
    const d = p.description.length;
    if (d < 110 || d > 160) problem('warn', `description is ${d} characters: ${p.description}`);
    if (p.mainLinks < 5) problem('warn', `only ${p.mainLinks} internal links in the page`);
    if (p.words < 150) problem('warn', `thin: ${p.words} words`);
  }
  for (const k of [
    'og:title',
    'og:description',
    'og:url',
    'og:type',
    'og:image',
    'og:image:alt',
    'twitter:card',
  ])
    if (!p.og[k]) problem('error', `no ${k}`);
  if (p.og['og:url'] && p.og['og:url'] !== p.canonical[0])
    problem('error', 'og:url is not the canonical');
  let last = 0;
  for (const [level, label] of p.headings) {
    if (level > last + 1) problem('warn', `h${last || 0} then h${level}: ${label}`);
    last = level;
  }
  const noAlt = p.imgs.filter((i) => i.alt === undefined);
  if (noAlt.length) problem('error', `${noAlt.length} images without alt (${noAlt[0].src ?? ''})`);
  const noSize = p.imgs.filter((i) => !(i.width && i.height));
  if (noSize.length)
    problem('error', `${noSize.length} images without size (${noSize[0].src ?? ''})`);
  const eager = p.imgs.filter((i) => i.fetchpriority === 'high');
  if (eager.length > 2) problem('warn', `${eager.length} images with fetchpriority high`);
  for (const a of p.anchors) {
    if (a.href !== undefined && !a.text) problem('warn', `link without text: ${a.href}`);
    if (/^(here|click here|read more|learn more|more|see more|link)$/i.test(a.text))
      problem('warn', `vague link text "${a.text}": ${a.href}`);
  }
  const dup = p.ids.filter((id, i) => p.ids.indexOf(id) !== i);
  if (dup.length) problem('warn', `ids used twice: ${[...new Set(dup)].slice(0, 4).join(', ')}`);
  if (p.thirdParty.length) problem('warn', `third-party scripts or styles: ${p.thirdParty[0]}`);
  if (p.kb > 300) problem('warn', `HTML is ${p.kb} KB`);
  p.types = checkLd(p, problem);
  if (indexed && w.path.split('?')[0] !== '/') {
    if (!p.types.includes('BreadcrumbList')) problem('error', 'no BreadcrumbList');
    const list = p.ld
      .flatMap((i) => (i.error ? [] : nodesOf(i)))
      .find((n) => n['@type'] === 'BreadcrumbList');
    const names = (list?.itemListElement ?? []).map((i) => i.name);
    const shown = p.crumbs[0] === 'Home' ? p.crumbs : ['Home', ...p.crumbs];
    if (p.crumbs.length && list && names.join(' / ') !== shown.join(' / '))
      problem(
        'warn',
        `breadcrumbs differ: "${p.crumbs.join(' / ')}" shown, "${names.join(' / ')}" in JSON-LD`,
      );
  }
  if (opt.verbose) console.log(`${p.status} ${p.kb}KB ${w.path}`);
}

// Titles and descriptions that two indexed pages share.
for (const field of ['title', 'description']) {
  const by = new Map();
  for (const p of pages.filter((x) => x.expect === 'index' && !x.path.includes('?')))
    by.set(p[field], [...(by.get(p[field]) ?? []), p.path]);
  for (const [v, paths] of by)
    if (paths.length > 1) add('error', paths[0], `same ${field} on ${paths.join(', ')}: ${v}`);
}

// Social images: every one that a page names has to load.
for (const src of new Set(pages.map((p) => p.og['og:image']).filter(Boolean))) {
  const url = new URL(src);
  if (url.origin !== site) add('error', src, 'og:image on another origin');
  const res = await get(url.pathname + url.search);
  if (res.status !== 200) add('error', url.pathname, `og:image status ${res.status}`);
  else if (!/^image\/(png|jpe?g)/.test(res.type))
    add('error', url.pathname, `og:image is ${res.type}`);
}

if (!opt.only) {
  for (const [path, target] of REDIRECTS) {
    const res = await get(path);
    const to = res.location ? new URL(res.location, base).pathname : '';
    // Astro's dev server explains the trailing slash rule instead of redirecting like the build.
    if (path.endsWith('/') && res.status === 404 && /127\.0\.0\.1|localhost/.test(base)) continue;
    if (![301, 308].includes(res.status) || to !== target)
      add('error', path, `wanted a 301 to ${target}, got ${res.status} ${to}`);
  }
  for (const path of MISSING) {
    const res = await get(path);
    if (res.status !== 404) add('error', path, `wanted 404, got ${res.status}`);
  }
}

// Internal links: each address once.
let checked = 0;
if (!opt['no-links']) {
  const from = new Map();
  for (const p of pages)
    for (const a of p.anchors) {
      if (!a.href?.startsWith('/') || NOT_A_PAGE.test(a.href)) continue;
      const path = a.href.split('#')[0];
      if (path && !from.has(path)) from.set(path, p.path);
    }
  for (const [path, source] of from) {
    // Filter links are many and all alike: one of each shape is enough.
    const res = await get(path);
    checked++;
    if (res.status >= 300)
      add('error', path, `linked from ${source}, status ${res.status} ${res.location ?? ''}`);
  }
}

// Clicks from home to every indexed URL (reads pages one and two clicks away).
if (opt.depth) {
  const level = new Map([['/', 0]]);
  let frontier = ['/'];
  const filters = new Map();
  for (let d = 1; d <= 3; d++) {
    const next = [];
    for (const path of frontier) {
      const res = await get(path);
      if (res.status !== 200) continue;
      for (const to of res.links ?? []) {
        if (level.has(to) || NOT_A_PAGE.test(to) || !crawlable(to)) continue;
        level.set(to, d);
        // Filter views are counted, not opened: they are noindex. Page 2, 3 … of a list count.
        if (!to.includes('?') || /[?&](cursor|p)=/.test(to)) next.push(to);
        else filters.set(to, path);
      }
    }
    frontier = next;
    console.log(`depth ${d}: ${next.length} new addresses, ${filters.size} filter views so far`);
  }
  const far = [...sitemapPaths.keys()].filter((p) => !level.has(p));
  const byKind = {};
  for (const p of far) byKind[kind(p)] = (byKind[kind(p)] ?? 0) + 1;
  if (far.length)
    add(
      'warn',
      '(site)',
      `${far.length} indexed URLs need more than 3 clicks: ${JSON.stringify(byKind)}, e.g. ${far.slice(0, 5).join(', ')}`,
    );
}

// ---- Report ---------------------------------------------------------------------------
const count = (l) => findings.filter((f) => f.level === l).length;
const grouped = new Map();
for (const f of findings) {
  const shape = `${f.level}: ${f.message
    .replace(/\d+/g, 'N')
    .replace(/([:(]).*/, '$1')
    .slice(0, 90)}`;
  grouped.set(shape, [...(grouped.get(shape) ?? []), f]);
}
for (const [shape, list] of [...grouped].sort((a, b) => b[1].length - a[1].length)) {
  console.log(`\n${list.length} x ${shape}`);
  for (const f of list.slice(0, opt.verbose ? Infinity : 6))
    console.log(`   ${f.path}  ${f.message.slice(0, 220)}`);
}
console.log(
  `\n${pages.length} pages of ${sitemapPaths.size} in the sitemaps, ${checked} links checked: ${count('error')} errors, ${count('warn')} warnings.`,
);
console.log(`By type: ${[...groups].map(([g, xs]) => `${g} ${xs.length}`).join(', ')}`);
if (opt.out)
  writeFileSync(
    opt.out,
    JSON.stringify(
      {
        findings,
        pages: pages.map(({ anchors, imgs, ids, ...p }) => ({
          ...p,
          imgs: imgs.length,
          links: anchors.length,
        })),
      },
      null,
      1,
    ),
  );
process.exitCode = count('error') ? 1 : 0;
