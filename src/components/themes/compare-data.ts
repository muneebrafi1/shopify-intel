/** What the compare tray on /themes needs to know about each theme, as small as it can be. */
import type { ComparisonLink, ThemeListItem } from '~/server/api/v1/types';
import { formatCount } from '~/lib/format';
import { NEEDS } from './finder/state';
import { capitalize, industryStores, leanings, priceText, seenIn } from './copy';

export interface TrayTheme {
  slug: string;
  name: string;
  price: string;
  stores: number;
  who: string;
  reviews: string;
  features: number;
  /** One letter per entry of `needs`: 1 when its maker lists it. */
  has: string;
}
export interface TrayData {
  themes: TrayTheme[];
  needs: string[];
  /** "dawn|horizon" → the page that compares them. */
  pairs: Record<string, string>;
}

export const pairKey = (a: string, b: string) => [a, b].sort().join('|');

export function trayData(
  themes: readonly ThemeListItem[],
  comparisons: readonly ComparisonLink[],
): TrayData {
  return {
    needs: NEEDS.map((n) => n.label),
    themes: themes.map((t) => {
      const [lean] = leanings(t.industries);
      return {
        slug: t.slug,
        name: t.name,
        price: priceText(t),
        stores: t.usage.stores,
        who: lean
          ? `${capitalize(industryStores(lean))}, ${lean.stores} of ${lean.of}`
          : t.industries.length >= 6
            ? 'All kinds of store'
            : (seenIn(t.industries) ?? 'Too few stores to say'),
        reviews: t.reviews
          ? `${t.reviews.positive_pct}% positive of ${formatCount(t.reviews.count)}`
          : 'Not read',
        features: t.evidence?.features.length ?? 0,
        has: NEEDS.map((n) => (t.evidence?.features.includes(n.item) ? '1' : '0')).join(''),
      };
    }),
    pairs: Object.fromEntries(comparisons.map((c) => [pairKey(c.a.slug, c.b.slug), c.href])),
  };
}
