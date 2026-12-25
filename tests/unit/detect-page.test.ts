import { describe, expect, it } from 'vitest';
import { APP_MARKUP, PAGES, demoRules, storefront } from '../../src/server/detect/dev-stores.ts';
import { appEvidence, readPage, readPrintedTheme } from '../../src/server/detect/read-page.ts';
import { cleanVersion, describeTheme, isNamedAfterStore } from '../../src/server/detect/theme.ts';

const KNOWN = [
  { slug: 'dawn', name: 'Dawn', theme_store_id: 887 },
  { slug: 'prestige', name: 'Prestige', theme_store_id: 855 },
];
const read = (html: string, over: { url?: string; headers?: HeadersInit } = {}) =>
  readPage(
    { html, headers: new Headers(over.headers), url: over.url ?? 'https://brand.com/' },
    demoRules(),
  );
const themeOf = (html: string, domain = 'brand.com') => {
  const printed = readPrintedTheme(html);
  return printed && describeTheme(printed, { domain, known: KNOWN });
};

describe('readPage', () => {
  it('reads a Dawn store: theme, version, number and apps', () => {
    const r = read(PAGES.dawn);
    expect(r).toMatchObject({
      kind: 'storefront',
      theme: { schema_name: 'Dawn', schema_version: '15.2.0', theme_store_id: 887 },
      password: false,
    });
    // klaviyo comes from the loader's list, judgeme from an app block, helpdesk (Gorgias) from an extension.
    expect(r.kind === 'storefront' && r.apps).toEqual([
      'helpdesk',
      'judgeme',
      'klaviyo',
      'onetrust',
      'recharge',
    ]);
  });

  it('is not fooled by "captcha" near the top of a real storefront', () => {
    expect(PAGES.dawn.slice(0, 4000)).toContain('captcha');
    expect(read(PAGES.dawn).kind).toBe('storefront');
  });

  it('says so when it had no rules to look for apps with', () => {
    const page = { html: PAGES.dawn, headers: new Headers(), url: 'https://brand.com/' };
    expect(readPage(page, null)).toMatchObject({ kind: 'storefront', apps: null });
  });

  it('knows a password page', () => {
    expect(read(PAGES.dawn, { url: 'https://brand.com/password' })).toMatchObject({
      password: true,
    });
    expect(read(PAGES.dawn, { url: 'https://brand.com/en/password/' })).toMatchObject({
      password: true,
    });
  });

  it('tells headless stores from themes and from other sites', () => {
    expect(read(PAGES.hydrogen)).toEqual({ kind: 'headless', hydrogen: true, apps: ['klaviyo'] });
    expect(read('<html></html>', { headers: { 'powered-by': 'Shopify, Hydrogen' } })).toMatchObject(
      { kind: 'headless', hydrogen: true },
    );
    expect(read(PAGES.headless)).toMatchObject({ kind: 'headless', hydrogen: false });
    expect(read(PAGES.woo)).toEqual({ kind: 'other', platform: 'WooCommerce' });
    expect(read(PAGES.plain)).toEqual({ kind: 'other', platform: null });
    expect(read(PAGES.challenge)).toEqual({ kind: 'bot-check' });
  });
});

describe('readPrintedTheme', () => {
  it('survives labels with semicolons, braces and quotes', () => {
    for (const name of ['Live; do not touch', 'v2 {new}', 'The "good" one']) {
      const html = storefront({ name, schema_name: 'Dawn', theme_store_id: 887 });
      expect(readPrintedTheme(html), name).toMatchObject({ name, schema_name: 'Dawn' });
    }
  });

  it('skips other uses of the name and broken JSON', () => {
    expect(readPrintedTheme('if (Shopify.theme) {} Shopify.theme.role = "main"')).toBeNull();
    expect(readPrintedTheme('Shopify.theme = {"name": oops};')).toBeNull();
    expect(
      readPrintedTheme('Shopify.theme.x; Shopify.theme = {"name":"a","schema_name":"Dawn"};'),
    ).toMatchObject({ schema_name: 'Dawn', theme_store_id: null });
  });

  it('reads hostile pages in linear time', () => {
    const started = performance.now();
    for (const piece of ['<script', '<script src="', '<!-- BEGIN app ', 'Shopify.theme = {', '<']) {
      const html = piece.repeat(Math.ceil(2_000_000 / piece.length));
      readPrintedTheme(html);
      appEvidence(html);
      read(html);
    }
    expect(performance.now() - started).toBeLessThan(4_000);
  });
});

describe('describeTheme', () => {
  it('trusts the Theme Store number, then the theme name', () => {
    expect(themeOf(PAGES.dawn)).toMatchObject({
      kind: 'catalogue',
      slug: 'dawn',
      name: 'Dawn',
      version: '15.2.0',
      basis: 'store-number',
      renamed: false,
    });
    expect(
      describeTheme(
        { name: 'x', schema_name: 'Whatever', schema_version: null, theme_store_id: 855 },
        { domain: 'brand.com', known: KNOWN },
      ),
    ).toMatchObject({ slug: 'prestige', renamed: true });
  });

  it('uses the Theme Store name when the page only prints the number', () => {
    const printed = { name: 'x', schema_name: null, schema_version: null, theme_store_id: 714 };
    const ctx = { domain: 'brand.com', known: KNOWN };
    expect(describeTheme(printed, { ...ctx, official: 'Focal' })).toMatchObject({
      kind: 'named',
      name: 'Focal',
      basis: 'store-number',
    });
    expect(describeTheme(printed, ctx)).toMatchObject({ kind: 'custom' });
    expect(read(PAGES.focal)).toMatchObject({ official: 'Focal' });
    expect(read(PAGES.renamed)).toMatchObject({ official: null });
  });

  it('sees through a renamed copy without repeating its working title', () => {
    const t = themeOf(PAGES.renamed);
    expect(t).toMatchObject({ slug: 'prestige', basis: 'theme-name', renamed: true });
    expect(JSON.stringify(t)).not.toContain('BFCM');
  });

  it('names themes we have no page for, and leaves custom ones unnamed', () => {
    expect(themeOf(PAGES.focal)).toMatchObject({ kind: 'named', slug: null, name: 'Focal' });
    expect(themeOf(PAGES.custom)).toMatchObject({ kind: 'custom', name: null });
    expect(themeOf(PAGES.own, 'own.com')).toMatchObject({ kind: 'own', name: null });
  });

  it('never prints text a page could use to talk to our visitors', () => {
    for (const schema_name of [
      'Call 1800555123 now',
      'visit evil.com',
      '<img src=x onerror=alert(1)>',
      'https://evil.example',
      'x'.repeat(60),
      '[Production] BFCM',
      'release/1.45.1',
    ])
      expect(
        describeTheme(
          { name: null, schema_name, schema_version: '1.0', theme_store_id: null },
          { domain: 'brand.com', known: KNOWN },
        ),
        schema_name,
      ).toMatchObject({ kind: 'custom', name: null });
  });

  it('keeps versions that look like versions', () => {
    expect(cleanVersion('15.2.0')).toBe('15.2.0');
    expect(cleanVersion('v3')).toBe('3');
    expect(cleanVersion('2024-11 <b>')).toBeNull();
    expect(cleanVersion(null)).toBeNull();
  });

  it('spots a theme named after its store', () => {
    expect(isNamedAfterStore('Allbirds 2.0', 'allbirds.com')).toBe(true);
    expect(isNamedAfterStore('Heath Ceramics 4.0', 'heathceramics.com')).toBe(true);
    expect(isNamedAfterStore('Dawn', 'heathceramics.com')).toBe(false);
  });
});

describe('appEvidence', () => {
  it('keeps tags, app blocks and queued scripts, and drops the rest', () => {
    const e = appEvidence(`<p>secret</p>${APP_MARKUP}`);
    expect(e).not.toContain('secret');
    expect(e).toContain('shopify://apps/judgeme/');
    expect(e).toContain('<script src="https://static.klaviyo.com/onsite/js/klaviyo.js');
  });
});
