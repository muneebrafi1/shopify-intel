/** The facts a list item holds on two apps or two themes, for a pair without its own page. */
import type { AppListItem, ThemeListItem } from '~/server/api/v1/types';
import { formatCount, formatPrice } from '~/lib/format';
import { PRICE_UNKNOWN, RATING_UNKNOWN } from '~/lib/listing';
import type { DiffRow } from './differences';
import { listModel } from './pair-line';
import { appPriceLine } from './verdict';
import { sharePct } from './words';

type Item = AppListItem | ThemeListItem;
const isTheme = (x: Item): x is ThemeListItem => 'theme_store_id' in x;
const row = (label: string, a: string, b: string): DiffRow => ({
  key: label,
  label,
  a,
  b,
  best: null,
});

export function quickFacts(a: Item, b: Item): DiffRow[] {
  const use = (x: Item) =>
    `${formatCount(x.usage.stores)} of ${formatCount(x.usage.denominator)} (${sharePct(x.usage.share)})`;
  const stores = row('Stores we found it on', use(a), use(b));
  if (isTheme(a) && isTheme(b)) {
    const price = (t: ThemeListItem) =>
      t.price.cents === 0
        ? 'Free'
        : t.price.cents
          ? `${formatPrice(t.price.cents)}, once`
          : (t.price.label ?? PRICE_UNKNOWN);
    const reviews = (t: ThemeListItem) =>
      t.reviews
        ? `${t.reviews.positive_pct}% positive of ${formatCount(t.reviews.count)}`
        : RATING_UNKNOWN;
    return [
      row('Price', price(a), price(b)),
      row('Theme Store reviews', reviews(a), reviews(b)),
      stores,
      row('Made by', a.vendor ?? 'Not listed', b.vendor ?? 'Not listed'),
    ];
  }
  if (isTheme(a) || isTheme(b)) return [stores];
  const price = (x: AppListItem) =>
    appPriceLine({ model: listModel(x), fromCents: x.pricing.from_cents });
  const rating = (x: AppListItem) =>
    x.rating === null
      ? RATING_UNKNOWN
      : `${x.rating.toFixed(1)} from ${formatCount(x.reviews ?? 0)} reviews`;
  return [
    row('What it is for', a.category?.name ?? 'Not listed', b.category?.name ?? 'Not listed'),
    row('Price', price(a), price(b)),
    row('App Store rating', rating(a), rating(b)),
    stores,
  ];
}
