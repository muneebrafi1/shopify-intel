/**
 * Any two apps, or any two themes, that have no comparison page: the verdict and the facts a list
 * item is enough for. Same rules as the full page (./verdict), so the two never disagree on price,
 * rating or use.
 */
import type { AppListItem, ThemeListItem } from '~/server/api/v1/types';
import { jobFor } from '~/components/apps/jobs';
import { formatCount, formatPrice } from '~/lib/format';
import { PRICE_UNKNOWN, RATING_UNKNOWN } from '~/lib/listing';
import type { DiffRow } from './differences';
import { listModel } from './pair-line';
import {
  answerFor,
  appPriceLine,
  appReasons,
  listFactSet,
  themeListFactSet,
  themeReasons,
  type Verdict,
} from './verdict';
import { sharePct } from './words';

type Item = AppListItem | ThemeListItem;
const isTheme = (x: Item): x is ThemeListItem => 'theme_store_id' in x;

export function quickVerdict(a: Item, b: Item): Verdict | null {
  const none = { same: [], watch: [] };
  if (isTheme(a) && isTheme(b)) {
    const [x, y] = [themeListFactSet(a, []), themeListFactSet(b, [])];
    const [ra, rb] = [themeReasons(x, y).slice(0, 3), themeReasons(y, x).slice(0, 3)];
    return { ...answerFor(x.name, y.name, ra, rb, null), a: ra, b: rb, ...none };
  }
  if (isTheme(a) || isTheme(b)) return null;
  const [x, y] = [listFactSet(a, listModel(a), null, []), listFactSet(b, listModel(b), null, [])];
  const [ra, rb] = [appReasons(x, y).slice(0, 3), appReasons(y, x).slice(0, 3)];
  if (a.category && b.category && a.category.slug !== b.category.slug)
    return {
      shape: 'jobs',
      answer: `These two do different jobs: ${x.name} is ${jobFor(a.category).one}, ${y.name} is ${jobFor(b.category).one}. Many stores run one of each, so you may not have to choose.`,
      a: ra,
      b: rb,
      ...none,
    };
  return { ...answerFor(x.name, y.name, ra, rb, null), a: ra, b: rb, ...none };
}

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
  const yes = (v: boolean | null) => (v === null ? 'Not listed' : v ? 'Yes' : 'No');
  return [
    row('What it is for', a.category?.name ?? 'Not listed', b.category?.name ?? 'Not listed'),
    row('Price', price(a), price(b)),
    row('App Store rating', rating(a), rating(b)),
    stores,
    row('Built for Shopify', yes(a.built_for_shopify), yes(b.built_for_shopify)),
    row('Made by', a.developer ?? 'Not listed', b.developer ?? 'Not listed'),
  ];
}
