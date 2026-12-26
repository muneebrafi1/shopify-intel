#!/usr/bin/env node
/**
 * Social cards (1200×630), drawn in the site's own look: a ticket-yellow field with condensed
 * black type, or a real capture with a yellow price ticket on it. src/lib/share-og.ts reads the
 * list of cards that exist, so run this whenever pages, names or captures change.
 *
 *   npm run ops:og-images -- --public
 *     Cards without a photo (home, index pages, tools, guides, teardowns, industries, section
 *     types) → public/og/. Commit them; they deploy with the site.
 *
 *   npm run ops:og-images -- --local-file <snapshot.sqlite> --out-dir <dir> [--upload]
 *     Store, theme, app and comparison cards → <dir>, then into the media bucket. Only after a
 *     successful upload are they added to data/curation/share-cards.json: commit that file and
 *     deploy, and pages start using them.
 *
 * Options: --kinds store,theme,app,compare   --only <slug,slug>   --limit <n>
 *          --captures <dir with shots/>   --bucket <name> (or R2_BUCKET)
 * --upload uses wrangler: WRANGLER_CONFIG and CLOUDFLARE_ACCOUNT_ID are read from the environment.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';
import { ONE_INK, ON_DARK, ON_YELLOW, markSvg } from '../../src/lib/brand-mark.ts';
import sharp from 'sharp';
import { GUIDES } from '../../src/components/guides/registry.ts';
import { displayThemeName, storeDisplayName } from '../../src/lib/format.ts';

const ROOT = resolve(new URL('../..', import.meta.url).pathname);
const { values: opt } = parseArgs({
  options: {
    public: { type: 'boolean', default: false },
    'local-file': { type: 'string' },
    'out-dir': { type: 'string', default: '/tmp/og-share' },
    captures: { type: 'string', default: join(ROOT, '.data/captures/objects') },
    kinds: { type: 'string', default: 'store,theme,app,compare' },
    only: { type: 'string' },
    limit: { type: 'string' },
    upload: { type: 'boolean', default: false },
    bucket: { type: 'string', default: process.env.R2_BUCKET },
  },
});
const siteConfig = readFileSync(join(ROOT, 'src/config/site.ts'), 'utf8');
const brand = /SITE_NAME = '([^']+)'/.exec(siteConfig)?.[1];
if (!brand) throw new Error('SITE_NAME not found in src/config/site.ts');
if (opt.upload && !opt.bucket) throw new Error('--upload needs --bucket <name> (or R2_BUCKET)');

const listFile = join(ROOT, 'data/curation/share-cards.json');
const list = JSON.parse(readFileSync(listFile, 'utf8'));
const saveList = () => writeFileSync(listFile, `${JSON.stringify(list, null, 2)}\n`);

const localDb = () => {
  const dir = join(ROOT, '.wrangler/state/v3/d1/miniflare-D1DatabaseObject');
  const file = readdirSync(dir).find((f) => f.endsWith('.sqlite') && !f.includes('metadata'));
  if (!file) throw new Error('No local database: pass --local-file <snapshot.sqlite>');
  return join(dir, file);
};
const db = new DatabaseSync(opt['local-file'] ? resolve(opt['local-file']) : localDb(), {
  readOnly: true,
});
const all = (sql, ...args) => db.prepare(sql).all(...args);
const count = (x) => Number(x).toLocaleString('en-US');
const some = (x, one, many = `${one}s`) => `${count(x)} ${x === 1 ? one : many}`;
/** "Klaviyo: Email Marketing & SMS" → "Klaviyo". */
const shortName = (name) => {
  const [first = '', ...rest] = name.split(/\s*[:|–—]\s*|\s*[‑-]\s+/);
  // "PC ‑ Custom Product Options" is not just "PC".
  return (first.length > 3 ? first : [first, ...rest].join(' ')).trim() || name;
};
/** What the store page says about a theme we have no page for (components/stores/query.ts). */
const letters = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
function themeLine({ key, title, theme, raw, custom }) {
  if (theme) return `Theme: ${theme}`;
  const name = displayThemeName({ rawName: raw, label: raw ?? '', isCustom: !!custom });
  if (!raw && !custom) return null;
  const own = [title, key.split('.')[0]].map(letters);
  return name === 'Custom theme' || own.some((n) => n.length >= 4 && letters(name).includes(n))
    ? 'Custom theme'
    : `Theme: ${name}`;
}

// ---- What each card says ---------------------------------------------------------------
/** No counts on these: they live in git and would go stale. */
const PAGES = {
  home: [
    'See what the best stores are built with',
    'The theme, the apps and every section behind real stores.',
  ],
  stores: [
    'Good stores, and what they run on',
    'Picked by hand. Each with its theme, its apps and its pages.',
  ],
  industries: ['What each kind of store runs', 'Fourteen industries side by side.'],
  themes: [
    'Themes, on the stores that run them',
    'What each one costs, who picks it and what it looks like in use.',
  ],
  apps: ['The right app for each job', 'What real stores chose, with prices and ratings.'],
  sections: [
    'Page sections from real stores',
    'Heroes, buy boxes, reviews and more, on desktop and phone.',
  ],
  compare: ['Compare two apps or two themes', 'When to pick which, and what each one costs.'],
  alternatives: [
    'Find an alternative',
    'What else does the job, what it costs and where it is better.',
  ],
  guides: ['Guides, counted on real stores', 'What stores run and how they build their pages.'],
  teardowns: ['Stores taken apart', 'Notes pinned to real pages, one store at a time.'],
  'theme-detector': [
    'See the theme and apps behind any store',
    'Paste an address. Free, without an account.',
  ],
  'theme-finder': [
    'Find a theme that fits your store',
    'Say what you sell and see what stores like yours run.',
  ],
  'stack-planner': [
    'What will your apps cost?',
    'Start from the apps stores like yours run and see the monthly total.',
  ],
  data: [
    'What stores run, to download',
    'Themes and apps counted on real stores. CSV and JSON, free.',
  ],
  brand: ['Logo and brand', 'The logo, the colors and a text to copy.'],
};
function pageCards() {
  const industries = all(
    `SELECT c.slug, c.name FROM store_categories c
     WHERE EXISTS (SELECT 1 FROM stores s WHERE s.category_slug = c.slug AND s.is_curated = 1)`,
  );
  const teardowns = all(
    `SELECT t.slug, t.title, s.name AS store FROM teardowns t JOIN stores s ON s.id = t.store_id
     WHERE t.published_at IS NOT NULL`,
  );
  const types = all(
    `SELECT DISTINCT t.slug, t.name FROM section_types t JOIN sections s ON s.section_type = t.slug`,
  );
  return [
    ...Object.entries(PAGES).map(([key, [title, line]]) => ({ kind: 'page', key, title, line })),
    ...GUIDES.map((g) => ({ kind: 'guide', key: g.slug, title: g.title, line: g.summary })),
    ...teardowns.map((t) => ({
      kind: 'teardown',
      key: t.slug,
      title: t.title,
      line: `${t.store}, taken apart page by page.`,
    })),
    ...industries.map((c) => ({
      kind: 'industry',
      key: c.slug,
      title: `${c.name} stores, and what they run on`,
      line: 'Their themes, their apps for each job, and every store.',
    })),
    ...industries.flatMap((c) => [
      {
        kind: 'industry',
        key: `${c.slug}-themes`,
        title: `Themes for ${c.name.toLowerCase()} stores`,
        line: 'The ones such stores really run, with prices and pictures.',
      },
      {
        kind: 'industry',
        key: `${c.slug}-apps`,
        title: `Apps for ${c.name.toLowerCase()} stores`,
        line: 'Job by job: what most of them use, and what it costs.',
      },
    ]),
    ...types.map((t) => ({
      kind: 'section',
      key: t.slug,
      title: `${t.name}: how real stores do it`,
      line: 'Examples on desktop and phone, with the theme and app behind each.',
    })),
  ];
}

/** Newest full-width home capture of a store, when it is on disk and not a blank page. */
async function capture(domain) {
  const dir = join(resolve(opt.captures), 'shots', domain, 'home/desktop');
  if (!existsSync(dir)) return null;
  const names = readdirSync(dir)
    .filter((f) => f.endsWith('.webp'))
    .sort();
  const file = names.filter((f) => f.endsWith('.top.webp')).at(-1) ?? names.at(-1);
  if (!file) return null;
  const image = sharp(join(dir, file));
  const { width = 0 } = await image.metadata();
  if (width < 900) return null;
  const { channels } = await image.stats();
  if (channels.reduce((n, c) => n + c.stdev, 0) / channels.length < 18) return null;
  const jpeg = await image
    .resize(1200, 630, { fit: 'cover', position: 'top' })
    .jpeg({ quality: 88 })
    .toBuffer();
  return `data:image/jpeg;base64,${jpeg.toString('base64')}`;
}

const picked = all('SELECT COUNT(*) AS n FROM stores WHERE is_curated = 1')[0].n;
const scanned = all("SELECT COUNT(*) AS n FROM stores WHERE status = 'active'")[0].n;
const BUCKET = {
  store: () =>
    all(
      `SELECT s.domain AS key, s.name, t.name AS theme, s.current_theme_name AS raw,
         s.current_theme_is_custom AS custom, s.app_count AS apps
       FROM stores s LEFT JOIN themes t ON t.id = s.current_theme_id
       WHERE s.is_curated = 1 AND s.status = 'active' ORDER BY s.domain`,
    ).map((row) => {
      const s = { ...row, title: storeDisplayName(row.name, row.key) };
      return {
        key: s.key,
        title: s.title,
        line: [themeLine(s), s.apps > 0 && some(s.apps, 'app')].filter(Boolean),
        photos: [s.key],
      };
    }),
  theme: () => {
    const on = all(
      `SELECT t.slug, s.domain FROM stores s JOIN themes t ON t.id = s.current_theme_id
       WHERE s.is_curated = 1 AND s.status = 'active'
       ORDER BY s.tranco_rank IS NULL, s.tranco_rank, s.domain`,
    );
    return all(
      `SELECT slug AS key, name AS title, price_cents, price_label FROM themes
       WHERE status = 'active' ORDER BY slug`,
    ).map((t) => {
      const stores = on.filter((s) => s.slug === t.key).map((s) => s.domain);
      return {
        ...t,
        line: [
          t.price_cents === 0 ? 'Free theme' : t.price_label ? `${t.price_label} theme` : 'Theme',
          stores.length > 0 && `on ${count(stores.length)} of ${count(picked)} stores we picked`,
        ].filter(Boolean),
        photos: stores.slice(0, 40),
      };
    });
  },
  app: () =>
    all(
      `SELECT a.slug AS key, a.short_name AS title, c.name AS job, COALESCE(st.store_count, 0) AS n
       FROM apps a LEFT JOIN app_categories c ON c.id = a.category_id
       LEFT JOIN app_stats st ON st.app_id = a.id
       WHERE a.status = 'active' AND COALESCE(st.store_count, 0) > 0 ORDER BY a.slug`,
    ).map((a) => ({
      ...a,
      title: shortName(a.title),
      line: `${a.job ? `${a.job} app` : 'App'} on ${count(a.n)} of ${count(scanned)} stores we scanned.`,
      photos: [],
    })),
  compare: () =>
    all(
      `SELECT c.slug AS key, c.kind, COALESCE(aa.short_name, ta.name) AS a, COALESCE(ab.short_name, tb.name) AS b
       FROM comparisons c
       LEFT JOIN apps aa ON c.kind = 'app' AND aa.id = c.a_id
       LEFT JOIN apps ab ON c.kind = 'app' AND ab.id = c.b_id
       LEFT JOIN themes ta ON c.kind = 'theme' AND ta.id = c.a_id
       LEFT JOIN themes tb ON c.kind = 'theme' AND tb.id = c.b_id
       ORDER BY c.slug`,
    ).map((c) => ({
      key: c.key,
      title: `${shortName(c.a)} vs ${shortName(c.b)}`,
      line: `When to pick which ${c.kind === 'theme' ? 'theme' : 'app'}, with prices and the stores that run them.`,
      photos: [],
    })),
};

// ---- The drawing ----------------------------------------------------------------------
const font = (name) =>
  `url(data:font/woff2;base64,${readFileSync(join(ROOT, 'src/styles/fonts', name)).toString('base64')}) format('woff2')`;
const html = `<!doctype html><meta charset="utf-8"><style>
@font-face{font-family:S;src:${font('shopfront-sans-latin-ext.woff2')};font-weight:400 750;font-stretch:75% 100%}
@font-face{font-family:S;src:${font('shopfront-sans-latin.woff2')};font-weight:400 750;font-stretch:75% 100%;unicode-range:U+20-7E,U+A0-FF,U+131,U+152-153,U+2013-2014,U+2018-201E,U+2022,U+2026,U+20AC,U+2122}
*{box-sizing:border-box;margin:0}
body{width:1200px;height:630px;overflow:hidden;background:#fd0;color:#000;font-family:S}
.brand{display:flex;align-items:center;font-weight:700;font-stretch:75%;letter-spacing:-.015em}
h1{font-weight:700;font-stretch:75%;letter-spacing:-.02em;line-height:.92;text-wrap:balance;overflow-wrap:break-word}
.plain{position:absolute;inset:0;padding:60px 72px 58px;display:flex;flex-direction:column;justify-content:space-between}
.plain .brand{gap:14px;font-size:46px}
.plain .brand svg{width:56px;height:46px}
.plain i{position:absolute;right:-70px;bottom:-120px;width:640px;opacity:.09}
.plain>:not(i){position:relative}
.plain p{font-size:31px;line-height:1.3;font-weight:500;max-width:980px;text-wrap:balance}
.photo{position:absolute;inset:0;background-size:cover;background-position:top}
.tag{position:absolute;left:0;bottom:44px;max-width:1010px;padding:32px 44px 32px 92px;background:#fd0;clip-path:polygon(34px 0,100% 0,100% 100%,34px 100%,0 calc(100% - 34px),0 34px)}
.tag::before{content:'';position:absolute;left:36px;top:50%;width:24px;height:24px;margin-top:-12px;border-radius:50%;background:#000}
.tag p{margin-top:14px;font-size:31px;font-weight:500;line-height:1.25}
.tag p span+span::before{content:', '}
.corner{position:absolute;right:0;top:0;padding:16px 24px 16px 20px;background:#000;color:#fff;gap:10px;font-size:29px}
.corner svg{width:35px;height:29px}
[hidden]{display:none!important}
</style>
<div class="plain"><i>${markSvg(ONE_INK)}</i><div class="brand">${markSvg(ON_YELLOW)}<span class="b"></span></div><h1></h1><p></p></div>
<div class="shot" hidden><div class="photo"></div><div class="brand corner">${markSvg(ON_DARK)}<span class="b"></span></div><div class="tag"><h1></h1><p></p></div></div>`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.setContent(html);
await page.evaluate(async (name) => {
  document.querySelectorAll('.b').forEach((el) => (el.textContent = name));
  await Promise.all([...document.fonts].map((f) => f.load()));
}, brand);

/** Fills the template, takes the biggest title size that fits, and returns a PNG. */
async function draw({ title, line, photo = null }) {
  await page.evaluate(
    async ({ title, line, photo }) => {
      const [plain, shot] = [document.querySelector('.plain'), document.querySelector('.shot')];
      plain.hidden = !!photo;
      shot.hidden = !photo;
      const card = photo ? shot : plain;
      const h1 = card.querySelector('h1');
      h1.textContent = title;
      card
        .querySelector('p')
        .replaceChildren(
          ...[line]
            .flat()
            .map((t) => Object.assign(document.createElement('span'), { textContent: t })),
        );
      if (photo) {
        const img = new Image();
        img.src = photo;
        await img.decode();
        card.querySelector('.photo').style.backgroundImage = `url(${photo})`;
      }
      const fits = photo
        ? () => h1.offsetHeight <= 190 && h1.scrollWidth <= h1.clientWidth + 1
        : () => h1.offsetHeight <= 330 && h1.scrollWidth <= h1.clientWidth + 1;
      for (let size = photo ? 104 : 150; size >= 40; size -= 4) {
        h1.style.fontSize = `${size}px`;
        if (fits()) break;
      }
    },
    { title, line, photo },
  );
  return page.screenshot({ type: 'png' });
}

const only = opt.only ? new Set(opt.only.split(',').map((s) => s.trim())) : null;
const limit = opt.limit ? Number(opt.limit) : Infinity;
const wanted = (cards) => cards.filter((c) => !only || only.has(c.key)).slice(0, limit);

if (opt.public) {
  const dir = join(ROOT, 'public/og');
  if (!only && limit === Infinity) rmSync(dir, { recursive: true, force: true });
  const cards = wanted(pageCards());
  for (const c of cards) {
    const file = join(dir, c.kind, `${c.key}.png`);
    mkdirSync(dirname(file), { recursive: true });
    // Two flat colours: a 16-colour palette keeps a card near 10 KB.
    await sharp(await draw(c))
      .png({ palette: true, colours: 16, compressionLevel: 9, effort: 10 })
      .toFile(file);
  }
  for (const kind of Object.keys(list.public))
    list.public[kind] = existsSync(join(dir, kind))
      ? readdirSync(join(dir, kind))
          .map((f) => f.replace(/\.png$/, ''))
          .sort()
      : [];
  saveList();
  console.log(`public/og: ${cards.length} cards`);
} else {
  const written = [];
  for (const kind of opt.kinds.split(',').map((s) => s.trim())) {
    if (!BUCKET[kind]) throw new Error(`Unknown kind ${kind}`);
    const cards = wanted(BUCKET[kind]());
    let photos = 0;
    for (const c of cards) {
      let photo = null;
      for (const domain of c.photos) if ((photo ??= await capture(domain))) break;
      if (photo) photos++;
      const line = photo || !Array.isArray(c.line) ? c.line : c.line.join(', ');
      const key = `${list.bucket.prefix}/${kind}/${c.key}.jpg`;
      const file = join(resolve(opt['out-dir']), key);
      mkdirSync(dirname(file), { recursive: true });
      await sharp(await draw({ title: c.title, line, photo }))
        .jpeg({ quality: 84, mozjpeg: true })
        .toFile(file);
      written.push({ key, file, kind, slug: c.key });
    }
    console.log(`${kind}: ${cards.length} cards, ${photos} with a capture`);
  }
  console.log(`${written.length} files in ${resolve(opt['out-dir'])}`);
  if (opt.upload) upload(written);
  else console.log('Not uploaded: pages keep /og-default.png for these.');
}
await browser.close();
db.close();

/** In chunks, with retries. A chunk that is in the bucket goes on the list straight away. */
function upload(files) {
  const CHUNK = 80;
  for (let i = 0; i < files.length; i += CHUNK) {
    const part = files.slice(i, i + CHUNK);
    const manifest = join(resolve(opt['out-dir']), 'r2-chunk.json');
    writeFileSync(manifest, JSON.stringify(part.map(({ key, file }) => ({ key, file }))));
    const args = ['wrangler', 'r2', 'bulk', 'put', opt.bucket, '--remote', '-f', manifest];
    args.push('--ct', 'image/jpeg', '--cc', 'public, max-age=86400', '--concurrency', '4', '-y');
    if (process.env.WRANGLER_CONFIG) args.push('--config', process.env.WRANGLER_CONFIG);
    for (let attempt = 1; ; attempt++) {
      const r = spawnSync('npx', args, {
        env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' },
        cwd: ROOT,
        encoding: 'utf8',
      });
      if (r.status === 0) break;
      const out = `${r.stdout ?? ''}${r.stderr ?? ''}`;
      if (attempt >= 8) throw new Error(`Upload failed: ${out.slice(-400)}`);
      const wait = /429|Too Many Requests/i.test(out) ? Math.min(180, 20 * 2 ** (attempt - 1)) : 10;
      console.error(`upload failed, trying again in ${wait}s`);
      spawnSync('sleep', [String(wait)]);
    }
    for (const { kind, slug } of part)
      list.bucket.keys[kind] = [...new Set([...list.bucket.keys[kind], slug])].sort();
    saveList();
    console.log(`uploaded ${Math.min(i + CHUNK, files.length)}/${files.length}`);
  }
  console.log('Commit data/curation/share-cards.json and deploy to use the new cards.');
}
