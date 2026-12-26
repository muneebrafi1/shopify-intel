#!/usr/bin/env node
/**
 * Opens every store and every capture on a running site and reports what looks wrong:
 * missing pictures, blank bands, pictures that never loaded, the same page shown for several
 * stores (bot checks, password pages), blank section crops and stores whose app list is empty.
 *
 *   node scripts/ops/check-live.mjs --base https://<site> [--out report.tsv] [--only a.com,b.com]
 *
 * Reads the public API only. One line per finding or capture, tab separated:
 *   STORE    domain, name, category, theme, app_count, apps listed, pages without a capture
 *   SHOT     domain, page, device, height, flat rows %, longest blank band, empty cells %,
 *            fold flat %, fingerprint, stamp, where that band starts, small copy present (1 or 0)
 *   SECTION  id, domain, page, device, type, height, flat rows %
 *   FAIL     url, reason
 */
import { writeFileSync } from 'node:fs';
import sharp from 'sharp';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const base = arg('base', '').replace(/\/$/, '');
if (!base) throw new Error('--base https://<site> is required');
const only = arg('only', '').split(',').filter(Boolean);
const agent = { 'user-agent': 'vitrine-check-live' };
const lines = [];

async function get(url, kind) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { headers: agent, signal: AbortSignal.timeout(60_000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return kind === 'json' ? (await res.json()).data : Buffer.from(await res.arrayBuffer());
    } catch (error) {
      if (attempt === 3) throw error;
      await new Promise((r) => setTimeout(r, attempt * 1500));
    }
  }
}

async function pool(items, size, work) {
  let next = 0;
  await Promise.all(
    Array.from({ length: size }, async () => {
      while (next < items.length) await work(items[next++]);
    }),
  );
}

async function listDomains() {
  if (only.length) return only;
  const domains = [];
  let cursor = '';
  do {
    const res = await fetch(`${base}/api/v1/stores?curated=true&limit=60${cursor}`, {
      headers: agent,
    });
    const body = await res.json();
    domains.push(...body.data.items.map((s) => s.domain));
    const token = body.meta.pagination.next_cursor;
    cursor = token ? `&cursor=${encodeURIComponent(token)}` : null;
  } while (cursor);
  return domains;
}

const deviation = (values) => {
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  return Math.sqrt(values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length);
};

async function measure(buffer, cssWidth) {
  const width = cssWidth === 1440 ? 180 : 130;
  const { data, info } = await sharp(buffer, { limitInputPixels: false })
    .greyscale()
    .resize({ width })
    .raw()
    .toBuffer({ resolveWithObject: true });
  const scale = cssWidth / width;
  const rows = [];
  for (let y = 0; y < info.height; y++) {
    const row = data.subarray(y * width, (y + 1) * width);
    rows.push(deviation([...row]) < 2.5);
  }
  let band = 0;
  let longest = 0;
  let start = 0;
  rows.forEach((flat, y) => {
    band = flat ? band + 1 : 0;
    if (band > longest) [longest, start] = [band, y - band + 1];
  });
  const cell = Math.round(width / 6);
  let empty = 0;
  let cells = 0;
  for (let y = 0; y + cell <= info.height; y += cell)
    for (let x = 0; x + cell <= width; x += cell) {
      const values = [];
      for (let j = 0; j < cell; j++)
        for (let i = 0; i < cell; i++) values.push(data[(y + j) * width + x + i]);
      cells++;
      if (deviation(values) < 1.5) empty++;
    }
  const fold = rows.slice(0, Math.round((cssWidth === 1440 ? 900 : 844) / scale));
  const share = (list) =>
    Math.round((100 * list.filter(Boolean).length) / Math.max(1, list.length));
  const tiny = await sharp(buffer, { limitInputPixels: false })
    .extract({
      left: 0,
      top: 0,
      width: (await sharp(buffer).metadata()).width,
      height: Math.min(
        (await sharp(buffer).metadata()).height,
        (await sharp(buffer).metadata()).width,
      ),
    })
    .greyscale()
    .resize(9, 8, { fit: 'fill' })
    .raw()
    .toBuffer();
  let print = 0n;
  for (let y = 0; y < 8; y++)
    for (let x = 0; x < 8; x++)
      print = (print << 1n) | (tiny[y * 9 + x] < tiny[y * 9 + x + 1] ? 1n : 0n);
  return {
    rows,
    scale,
    share,
    flat: share(rows),
    band: Math.round(longest * scale),
    start: Math.round(start * scale),
    empty: Math.round((100 * empty) / Math.max(1, cells)),
    fold: share(fold),
    print: print.toString(16).padStart(16, '0'),
  };
}

const domains = await listDomains();
console.error(`${domains.length} stores`);
const shots = [];
await pool(domains, 4, async (domain) => {
  try {
    const d = await get(`${base}/api/v1/stores/${domain}`, 'json');
    const missing = [];
    for (const page of d.pages)
      for (const device of ['desktop', 'mobile']) {
        const shot = page.screenshots[device];
        if (!shot || shot.is_placeholder) missing.push(`${page.page_type.slug}/${device}`);
        else shots.push({ domain, page: page.page_type.slug, device, shot });
      }
    const s = d.store;
    lines.push(
      [
        'STORE',
        domain,
        s.display_name,
        s.category?.slug ?? '',
        s.theme.label,
        s.app_count,
        d.apps.total,
        missing.join(','),
      ].join('\t'),
    );
  } catch (error) {
    lines.push(['FAIL', `/api/v1/stores/${domain}`, error.message].join('\t'));
  }
});
console.error(`${shots.length} captures`);
let done = 0;
await pool(shots, 8, async ({ domain, page, device, shot }) => {
  try {
    const m = await measure(await get(shot.image.src, 'buffer'), shot.width);
    const small = await fetch(shot.image.src.replace(/\.webp$/, '.top.webp'), {
      method: 'HEAD',
      headers: agent,
    });
    const stamp = shot.image.src.match(/(\d{8}T\d{6}Z)/)?.[1] ?? '';
    lines.push(
      [
        'SHOT',
        domain,
        page,
        device,
        shot.height,
        m.flat,
        m.band,
        m.empty,
        m.fold,
        m.print,
        stamp,
        m.start,
        small.ok ? 1 : 0,
      ].join('\t'),
    );
    for (const s of shot.sections) {
      const part = m.rows.slice(
        Math.round(s.rect.y / m.scale),
        Math.round((s.rect.y + s.rect.h) / m.scale),
      );
      const flat = m.share(part);
      if (s.rect.h >= 60 && flat >= 90 && s.rect.w >= shot.width * 0.9)
        lines.push(['SECTION', s.id, domain, page, device, s.type.slug, s.rect.h, flat].join('\t'));
    }
  } catch (error) {
    lines.push(['FAIL', shot.image.src.replace(base, ''), error.message].join('\t'));
  }
  if (++done % 500 === 0) console.error(`${done} checked`);
});
lines.sort();
const report = `${lines.join('\n')}\n`;
if (arg('out')) writeFileSync(arg('out'), report);
console.log(report);
