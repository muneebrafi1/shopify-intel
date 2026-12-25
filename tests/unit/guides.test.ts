import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { GUIDES, guideBySlug } from '../../src/components/guides/registry.ts';
import { GUIDE_CALLS } from '../../src/components/guides/inputs.ts';
import { endpoints } from '../../src/server/api/v1/registry.ts';
import { ROOT } from './helpers/db.ts';

describe('guides registry', () => {
  it('has one page per guide and one guide per page', () => {
    const pages = readdirSync(join(ROOT, 'src/pages/guides'))
      .filter((f) => f.endsWith('.astro') && f !== 'index.astro')
      .map((f) => f.replace(/\.astro$/, ''))
      .sort();
    expect(GUIDES.map((g) => g.slug).sort()).toEqual(pages);
  });

  it('keeps the trademark out of visible titles and fits search results', () => {
    for (const g of GUIDES) {
      expect(g.title).not.toMatch(/shopify/i);
      expect(g.seoTitle).toMatch(/shopify/i);
      expect(g.seoTitle.length, g.slug).toBeLessThanOrEqual(75);
      expect(g.description.length, g.slug).toBeLessThanOrEqual(175);
      expect(g.updated >= g.published).toBe(true);
    }
  });

  it('points only at other guides that exist', () => {
    for (const g of GUIDES) {
      expect(g.related.length).toBeGreaterThan(1);
      for (const slug of g.related) {
        expect(slug).not.toBe(g.slug);
        expect(guideBySlug(slug).slug).toBe(slug);
      }
    }
    expect(() => guideBySlug('nope')).toThrow();
  });

  it('lists valid API calls for the page cache', () => {
    for (const [method, input] of GUIDE_CALLS) {
      const endpoint = endpoints[method as keyof typeof endpoints];
      expect(endpoint, method).toBeDefined();
      expect(endpoint.input.safeParse(input).success, `${method} ${JSON.stringify(input)}`).toBe(
        true,
      );
    }
  });
});
