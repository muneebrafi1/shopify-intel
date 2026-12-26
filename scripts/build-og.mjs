#!/usr/bin/env node
/**
 * Brand images, generated from SITE_NAME and SITE_TAGLINE in src/config/site.ts:
 * public/og-default.png (1200×630), favicon.svg/.ico, apple-touch-icon.png, icon-192/512.png,
 * and public/brand (downloads on /brand). Needs python3 with fonttools for the outlined name.
 * Re-run whenever the brand name, tagline or mark changes: node scripts/build-og.mjs
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import sharp from 'sharp';
import {
  ONE_INK,
  ON_DARK,
  ON_LIGHT,
  ON_YELLOW,
  markShapes,
  markSvg,
  tileSvg,
} from '../src/lib/brand-mark.ts';

const ROOT = new URL('..', import.meta.url).pathname;
const pub = (name) => join(ROOT, 'public', name);
const siteConfig = readFileSync(join(ROOT, 'src/config/site.ts'), 'utf8');
const brand = /SITE_NAME = '([^']+)'/.exec(siteConfig)?.[1];
const tagline = /SITE_TAGLINE = '([^']+)'/.exec(siteConfig)?.[1];
if (!brand || !tagline) {
  throw new Error('SITE_NAME / SITE_TAGLINE not found in src/config/site.ts');
}
const esc = (s) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

const favicon = tileSvg({ radius: 12, pad: 7 });
writeFileSync(pub('favicon.svg'), `${favicon}\n`);

/** App icons fill the square; launchers round the corners and may crop to a circle. */
const appIcon = tileSvg({ radius: 0, pad: 14 });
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
.b svg{width:66px;height:54px}
h1{max-width:980px;font-size:132px;line-height:.9;font-weight:700;font-stretch:75%;letter-spacing:-.02em;text-wrap:balance}
p{font-size:32px;line-height:1.35;font-weight:500;max-width:900px;white-space:nowrap}
i{position:absolute;right:-70px;bottom:-120px;width:640px;opacity:.09}
.b,h1,p{position:relative}
</style><i>${markSvg(ONE_INK)}</i><div class="b">${markSvg(ON_YELLOW)}${esc(brand)}</div><h1>${esc(tagline)}</h1><p>See the theme, the apps and every section behind each one.</p>`;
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
// ---- Downloads on /brand: the mark and the logo as drawings and as pictures ----
const kit = join(ROOT, 'public/brand');
rmSync(kit, { recursive: true, force: true });
mkdirSync(kit, { recursive: true });
const word = execFileSync(
  'python3',
  [
    join(ROOT, 'scripts/fonts/outline.py'),
    join(ROOT, 'src/styles/fonts/shopfront-sans-latin.woff2'),
    brand,
  ],
  { encoding: 'utf8' },
);
const { d: wordPath, width: wordWidth } = JSON.parse(word);
/** Mark and wordmark side by side; the word is outlined, so no font is needed to open it. */
const lockup = (ink, color) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${Math.ceil(80 + wordWidth)} 52"><g transform="translate(0 -6)">${markShapes(ink)}</g><path transform="translate(78 50.5)" d="${wordPath}" fill="${color}"/></svg>`;
const files = {
  'logo-on-light': lockup(ON_LIGHT, '#000'),
  'logo-on-dark': lockup(ON_DARK, '#fff'),
  'logo-on-yellow': lockup(ON_YELLOW, '#000'),
  'mark-on-light': markSvg(ON_LIGHT),
  'mark-on-dark': markSvg(ON_DARK),
  'app-icon': tileSvg({ radius: 14, pad: 11 }),
};
for (const [name, svg] of Object.entries(files)) {
  writeFileSync(join(kit, `${name}.svg`), `${svg}\n`);
  const width = name.startsWith('logo') ? 1600 : 1024;
  await sharp(Buffer.from(svg), { density: 1600, limitInputPixels: false })
    .resize({ width })
    .png({ compressionLevel: 9, palette: true })
    .toFile(join(kit, `${name}.png`));
}
/** Profile picture (square) and cover for social accounts. */
await sharp(Buffer.from(tileSvg({ radius: 0, pad: 15 })), { density: 1200 })
  .resize(800, 800)
  .png({ palette: true })
  .toFile(join(kit, 'profile.png'));
const cover = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1500 500"><rect width="1500" height="500" fill="#fd0"/><g transform="translate(830 -70) scale(11)" opacity=".1">${markShapes(ONE_INK)}</g><g transform="translate(90 172) scale(3)">${lockup(ON_YELLOW, '#000').replace('<svg ', `<svg width="${80 + wordWidth}" height="52" `)}</g></svg>`;
await sharp(Buffer.from(cover), { density: 144 })
  .resize(1500, 500)
  .png({ palette: true })
  .toFile(join(kit, 'cover.png'));
console.log(
  'Generated og-default.png, favicon.svg, favicon.ico, apple-touch-icon.png, icon-*.png, public/brand',
);
