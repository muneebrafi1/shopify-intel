import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe as group, expect, it } from 'vitest';
import cards from '../../data/curation/share-cards.json' with { type: 'json' };
import { GUIDES } from '../../src/components/guides/registry.ts';
import { SITE_NAME } from '../../src/config/site.ts';
import {
  breadcrumbList,
  describe,
  fitting,
  fullTitle,
  isView,
  ldScript,
  lowercaseHref,
} from '../../src/lib/seo.ts';
import { shareOgSrc } from '../../src/lib/share-og.ts';

const at = (path: string) => new URL(path, 'https://example.test');

group('titles and descriptions', () => {
  it('adds the brand only when the whole title still shows', () => {
    expect(fullTitle('Dawn theme')).toBe(`Dawn theme | ${SITE_NAME}`);
    const long = 'What Shopify theme does Thursday Boot Co. use? Atlantic';
    expect(fullTitle(long.padEnd(62, '.'))).toBe(long.padEnd(62, '.'));
  });
  it('takes the most telling version that fits', () => {
    expect(fitting(10, 'much too long for it', 'fits', 'ok')).toBe('fits');
    expect(fitting(3, 'too long', 'still too long')).toBe('still too long');
  });
  it('adds whole sentences and never runs over', () => {
    expect(describe('One.', null, false, ['x'.repeat(200), 'Two.'], 'Three.')).toBe(
      'One. Two. Three.',
    );
    const cut = describe(`${'word '.repeat(20)}ends here. ${'more '.repeat(30)}`);
    expect(cut.endsWith('ends here.')).toBe(true);
    expect(describe('word '.repeat(60)).length).toBeLessThanOrEqual(156);
  });
});

group('addresses', () => {
  it('knows a filtered view from a tagged link', () => {
    for (const p of ['/stores?theme=dawn', '/stores?cursor=x&p=2', '/apps/x?utm_source=a&device=m'])
      expect(isView(at(p))).toBe(true);
    for (const p of ['/stores', '/stores?utm_source=a&utm_medium=b', '/?ref=x&gclid=1'])
      expect(isView(at(p))).toBe(false);
  });
  it('sends uppercase slugs to the lowercase page', () => {
    expect(lowercaseHref(at('/apps/Klaviyo?utm_source=X'))).toBe('/apps/klaviyo?utm_source=X');
    expect(lowercaseHref(at('/apps/klaviyo'))).toBeNull();
  });
});

group('structured data', () => {
  it('is one graph that no name can break out of', () => {
    const out = ldScript([
      { '@context': 'https://schema.org', '@type': 'Thing', name: '</script><b>' },
    ]);
    expect(out).not.toContain('<');
    const data = JSON.parse(out);
    expect(data['@context']).toBe('https://schema.org');
    expect(data['@graph']).toEqual([{ '@type': 'Thing', name: '</script><b>' }]);
  });
  it('starts breadcrumbs at home, once', () => {
    const names = (crumbs: { label: string; href?: string }[]) =>
      (breadcrumbList(at('/'), crumbs, '/themes/dawn').itemListElement as { name: string }[]).map(
        (i) => i.name,
      );
    expect(names([{ label: 'Themes', href: '/themes' }, { label: 'Dawn' }])).toEqual([
      'Home',
      'Themes',
      'Dawn',
    ]);
    expect(names([{ label: 'Home', href: '/' }, { label: 'Dawn' }])).toEqual(['Home', 'Dawn']);
  });
});

group('social cards', () => {
  it('only names files that exist, and has one for every guide', () => {
    for (const [kind, keys] of Object.entries(cards.public))
      for (const key of keys)
        expect(existsSync(resolve(`public/og/${kind}/${key}.png`)), `${kind}/${key}`).toBe(true);
    for (const g of GUIDES) expect(shareOgSrc('guide', g.slug)).toBe(`/og/guide/${g.slug}.png`);
    expect(shareOgSrc('page', 'home')).toBe('/og/page/home.png');
  });
  it('gives nothing for a card that was never uploaded', () => {
    expect(shareOgSrc('store', 'not-a-store.example')).toBeUndefined();
  });
});
