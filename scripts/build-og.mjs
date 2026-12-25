#!/usr/bin/env node
/**
 * Brand images, generated from SITE_NAME and SITE_TAGLINE in src/config/site.ts:
 * public/og-default.png (1200×630), favicon.svg/.ico, apple-touch-icon.png, icon-192/512.png.
 * Re-run whenever the brand name, tagline or mark changes: node scripts/build-og.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import sharp from 'sharp';

const ROOT = new URL('..', import.meta.url).pathname;
const pub = (name) => join(ROOT, 'public', name);
const siteConfig = readFileSync(join(ROOT, 'src/config/site.ts'), 'utf8');
const brand = /SITE_NAME = '([^']+)'/.exec(siteConfig)?.[1];
const tagline = /SITE_TAGLINE = '([^']+)'/.exec(siteConfig)?.[1];
if (!brand || !tagline) {
  throw new Error('SITE_NAME / SITE_TAGLINE not found in src/config/site.ts');
}
const esc = (s) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

/** The mark: a price ticket. Keep in sync with src/components/site/Logo.astro. */
const TICKET =
  'M7 .5h6a2 2 0 0 1 1.4.6l3 3A2 2 0 0 1 18 5.5v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-12a2 2 0 0 1 .6-1.4l3-3A2 2 0 0 1 7 .5Z';
const mark = (fill, ink) =>
  `<path d="${TICKET}" fill="${fill}"/><circle cx="10" cy="4.7" r="1.5" fill="${ink}"/><path d="M5.5 10h9v2.2h-9zM5.5 14H11v2.2H5.5z" fill="${ink}"/>`;

const favicon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20">${mark('#fd0', '#000')}</svg>`;
writeFileSync(pub('favicon.svg'), `${favicon}\n`);

/** App icons sit on yellow so the ticket reads as black on any launcher. */
const appIcon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-6 -6 32 32"><rect x="-6" y="-6" width="32" height="32" fill="#fd0"/>${mark('#000', '#fd0')}</svg>`;
for (const [name, size] of [
  ['apple-touch-icon.png', 180],
  ['icon-192.png', 192],
  ['icon-512.png', 512],
]) {
  await sharp(Buffer.from(appIcon), { density: 1200 }).resize(size, size).png().toFile(pub(name));
}

/** .ico: a directory of PNG images. */
const sizes = [16, 32, 48];
const pngs = await Promise.all(
  sizes.map((s) =>
    sharp(Buffer.from(favicon), { density: 1200 })
      .resize(s, s, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png()
      .toBuffer(),
  ),
);
const head = Buffer.alloc(6 + 16 * sizes.length);
head.writeUInt16LE(1, 2);
head.writeUInt16LE(sizes.length, 4);
let offset = head.length;
pngs.forEach((png, i) => {
  const at = 6 + 16 * i;
  head.writeUInt8(sizes[i], at);
  head.writeUInt8(sizes[i], at + 1);
  head.writeUInt16LE(1, at + 4);
  head.writeUInt16LE(32, at + 6);
  head.writeUInt32LE(png.length, at + 8);
  head.writeUInt32LE(offset, at + 12);
  offset += png.length;
});
writeFileSync(pub('favicon.ico'), Buffer.concat([head, ...pngs]));

const font = readFileSync(join(ROOT, 'src/styles/fonts/shopfront-sans-latin.woff2')).toString(
  'base64',
);
const html = `<!doctype html><meta charset="utf-8"><style>
@font-face{font-family:S;src:url(data:font/woff2;base64,${font}) format('woff2');font-weight:400 750;font-stretch:75% 100%}
*{box-sizing:border-box;margin:0}
body{width:1200px;height:630px;padding:64px 72px;background:#fd0;color:#000;font-family:S;display:flex;flex-direction:column;justify-content:space-between;position:relative;overflow:hidden}
.b{display:flex;align-items:center;gap:16px;font-size:52px;font-weight:700;font-stretch:75%;letter-spacing:-.015em}
.b svg{width:52px;height:52px}
h1{max-width:980px;font-size:132px;line-height:.9;font-weight:700;font-stretch:75%;letter-spacing:-.02em;text-wrap:balance}
p{font-size:32px;line-height:1.35;font-weight:500;max-width:900px;white-space:nowrap}
i{position:absolute;right:72px;top:64px;width:56px;height:56px;border-radius:50%;background:#000}
</style><i></i><div class="b"><svg viewBox="0 0 20 20">${mark('#000', '#fd0')}</svg>${esc(brand)}</div><h1>${esc(tagline)}</h1><p>See the theme, the apps and every section behind each one.</p>`;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.setContent(html);
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: pub('og-default.png') });
await browser.close();
await sharp(readFileSync(pub('og-default.png')))
  .png({ compressionLevel: 9, palette: true })
  .toBuffer()
  .then((b) => writeFileSync(pub('og-default.png'), b));
console.log('Generated og-default.png, favicon.svg, favicon.ico, apple-touch-icon.png, icon-*.png');
