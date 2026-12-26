/**
 * The comparison tables: first only the rows where the two sides differ, in plain words with the
 * better side named, then every fact we hold.
 */
import type { ComparisonDetail } from '~/server/api/v1/types';
import { formatCount, formatDate, formatPrice, pluralize } from '~/lib/format';
import { RATING_UNKNOWN, PRICE_UNKNOWN } from '~/lib/listing';
import {
  appFactSet,
  freePlanCovers,
  themeFactSet,
  MIN_REVIEWS,
  orderFeatures,
  type Side,
} from './verdict';
import { sharePct } from './words';

export interface DiffRow {
  key: string;
  label: string;
  a: string;
  b: string;
  /** The side a shopper for this fact would take, and why in a word or two. */
  best: { side: Side; word: string } | null;
}

const NOT_LISTED = 'Not listed';

type Better = 'higher' | 'lower';
function best(a: number | null, b: number | null, better: Better, word: string): DiffRow['best'] {
  if (a === null || b === null || a === b) return null;
  return { side: a > b === (better === 'higher') ? 'a' : 'b', word };
}
const either = (a: boolean, b: boolean, word: string): DiffRow['best'] =>
  a === b ? null : { side: a ? 'a' : 'b', word };

const listOr = (items: readonly string[], none: string, max = 5) =>
  items.length === 0
    ? none
    : items.length > max
      ? `${items.slice(0, max).join(', ')} and ${items.length - max} more`
      : items.join(', ');

const upperFirst = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function differences(cmp: ComparisonDetail): DiffRow[] {
  const rows = cmp.apps ? appRows(cmp) : themeRows(cmp);
  // What we could not read on one side is a gap in our data, not a difference (price aside: a
  // listing without a price is worth knowing).
  const gap = (r: DiffRow) => [r.a, r.b].some((v) => v === NOT_LISTED || v === RATING_UNKNOWN);
  return rows.filter((r) => r.a !== r.b && !gap(r));
}

function appRows(cmp: ComparisonDetail): DiffRow[] {
  const [x, y] = [appFactSet(cmp, 'a'), appFactSet(cmp, 'b')];
  const free = (m: typeof x.model) =>
    ({
      free: 'Yes, and no paid plan listed',
      install: 'Says "Free to install"',
      freemium: 'Yes',
      limited: 'Only to try it out',
      paid: 'No',
      unknown: NOT_LISTED,
    })[m];
  const real = (m: typeof x.model) => m === 'free' || m === 'freemium';
  const paid = (s: typeof x) =>
    s.fromCents
      ? `${formatPrice(s.fromCents)} a month`
      : s.model === 'free'
        ? 'None listed'
        : PRICE_UNKNOWN;
  const days = (d: number | null) => (d ? pluralize(d, 'day') : NOT_LISTED);
  const rating = (s: typeof x) =>
    s.rating === null ? RATING_UNKNOWN : `${s.rating.toFixed(1)} out of 5`;
  const fair = (x.reviews ?? 0) >= MIN_REVIEWS && (y.reviews ?? 0) >= MIN_REVIEWS;
  return [
    {
      key: 'free',
      label: 'Free plan',
      a: free(x.model),
      b: free(y.model),
      best:
        x.model === 'unknown' || y.model === 'unknown'
          ? null
          : either(real(x.model), real(y.model), 'Free to start'),
    },
    {
      key: 'free-limit',
      label: 'What the free plan covers',
      a: freePlanCovers(cmp, 'a') ?? NOT_LISTED,
      b: freePlanCovers(cmp, 'b') ?? NOT_LISTED,
      best: null,
    },
    {
      key: 'price',
      label: 'Cheapest paid plan',
      a: paid(x),
      b: paid(y),
      best: x.fromCents && y.fromCents ? best(x.fromCents, y.fromCents, 'lower', 'Cheaper') : null,
    },
    {
      key: 'trial',
      label: 'Free trial of paid plans',
      a: days(x.trialDays),
      b: days(y.trialDays),
      best: best(x.trialDays, y.trialDays, 'higher', 'Longer'),
    },
    {
      key: 'rating',
      label: 'App Store rating',
      a: rating(x),
      b: rating(y),
      best: fair ? best(x.rating, y.rating, 'higher', 'Higher') : null,
    },
    {
      key: 'reviews',
      label: 'App Store reviews',
      a: x.reviews === null ? NOT_LISTED : formatCount(x.reviews),
      b: y.reviews === null ? NOT_LISTED : formatCount(y.reviews),
      best: best(x.reviews, y.reviews, 'higher', 'More'),
    },
    {
      key: 'stores',
      label: 'Stores we found it on',
      a: `${formatCount(x.stores)} (${sharePct(x.stores / x.scanned)})`,
      b: `${formatCount(y.stores)} (${sharePct(y.stores / y.scanned)})`,
      best: best(x.stores, y.stores, 'higher', 'More stores'),
    },
    {
      key: 'badge',
      label: 'Built for Shopify, Shopify’s quality badge',
      a: x.badge === null ? NOT_LISTED : x.badge ? 'Yes' : 'No',
      b: y.badge === null ? NOT_LISTED : y.badge ? 'Yes' : 'No',
      best: x.badge === null || y.badge === null ? null : either(x.badge, y.badge, 'Has it'),
    },
    {
      key: 'languages',
      label: 'Languages the app comes in',
      a: x.languages ? formatCount(x.languages) : NOT_LISTED,
      b: y.languages ? formatCount(y.languages) : NOT_LISTED,
      best: best(x.languages, y.languages, 'higher', 'More'),
    },
    {
      key: 'listed',
      label: 'Filed on the App Store under',
      a: x.listedUnder ?? NOT_LISTED,
      b: y.listedUnder ?? NOT_LISTED,
      best: null,
    },
    ...(cmp.topics && cmp.topics.a.length + cmp.topics.b.length > 0
      ? [
          {
            key: 'topics',
            label: 'Named only in its own listing',
            a: upperFirst(listOr(cmp.topics.a, 'Nothing the other leaves out', 8)),
            b: upperFirst(listOr(cmp.topics.b, 'Nothing the other leaves out', 8)),
            best: null,
          },
        ]
      : []),
  ];
}

function themeRows(cmp: ComparisonDetail): DiffRow[] {
  const [x, y] = [themeFactSet(cmp, 'a'), themeFactSet(cmp, 'b')];
  const { a, b } = cmp.themes!;
  const reviews = (s: typeof x) =>
    s.positivePct === null || s.reviews === null
      ? NOT_LISTED
      : `${s.positivePct}% positive of ${formatCount(s.reviews)}`;
  const listed = (t: typeof a) =>
    new Set(t.theme_store?.features.flatMap((g) => g.items) ?? []).size || null;
  const price = (t: typeof a) => {
    const { cents, label } = t.theme.price;
    return cents === 0 ? 'Free' : cents ? `${formatPrice(cents)}, once` : (label ?? PRICE_UNKNOWN);
  };
  const [fa, fb] = [listed(a), listed(b)];
  const comparable = fa !== null && fb !== null;
  return [
    {
      key: 'price',
      label: 'Price',
      a: price(a),
      b: price(b),
      best: best(x.priceCents, y.priceCents, 'lower', 'Cheaper'),
    },
    {
      key: 'reviews',
      label: 'Theme Store reviews',
      a: reviews(x),
      b: reviews(y),
      best:
        (x.reviews ?? 0) >= 15 && (y.reviews ?? 0) >= 15
          ? best(x.positivePct, y.positivePct, 'higher', 'Happier')
          : null,
    },
    {
      key: 'features',
      label: 'Features its Theme Store page lists',
      a: fa === null ? NOT_LISTED : formatCount(fa),
      b: fb === null ? NOT_LISTED : formatCount(fb),
      best: comparable ? best(fa, fb, 'higher', 'More') : null,
    },
    {
      key: 'presets',
      label: 'Ready-made looks (presets)',
      a: x.presets ? formatCount(x.presets) : NOT_LISTED,
      b: y.presets ? formatCount(y.presets) : NOT_LISTED,
      best: x.presets && y.presets ? best(x.presets, y.presets, 'higher', 'More') : null,
    },
    {
      key: 'stores',
      label: 'Stores we found it on',
      a: `${formatCount(x.stores)} (${sharePct(x.stores / x.scanned)})`,
      b: `${formatCount(y.stores)} (${sharePct(y.stores / y.scanned)})`,
      best: best(x.stores, y.stores, 'higher', 'More stores'),
    },
    {
      key: 'vendor',
      label: 'Made by',
      a: x.vendor ?? NOT_LISTED,
      b: y.vendor ?? NOT_LISTED,
      best: null,
    },
  ];
}

/** Features only one Theme Store page lists, the telling ones first. */
export function featureGap(cmp: ComparisonDetail): Record<Side, string[]> | null {
  if (!cmp.themes) return null;
  const gap = {
    a: orderFeatures(themeFactSet(cmp, 'a').onlyHere),
    b: orderFeatures(themeFactSet(cmp, 'b').onlyHere),
  };
  return gap.a.length + gap.b.length > 0 ? gap : null;
}

// ---------------------------------------------------------------------------------------------
// Every fact
// ---------------------------------------------------------------------------------------------
export interface FactRow {
  label: string;
  a: string;
  b: string;
}
const LABELS: Record<string, string> = {
  category: 'Our category',
  reviews: 'Reviews behind the rating',
  from_price: 'Cheapest paid plan',
  trial_days: 'Free trial of paid plans',
  launched_on: 'On the App Store since',
  languages: 'Languages the app comes in',
  stores: 'Stores we found it on',
  share: 'Share of the stores we checked',
  sections: 'Sections in our library',
  vendor: 'Made by',
  versions: 'Versions we have seen on stores',
};

const UNKNOWN: Record<string, string> = {
  price: PRICE_UNKNOWN,
  from_price: PRICE_UNKNOWN,
  rating: RATING_UNKNOWN,
};

/** The full table: the API's rows, then the few facts only the detail holds. */
export function allFacts(cmp: ComparisonDetail): FactRow[] {
  const cell = (row: ComparisonDetail['matrix'][number], side: Side) => {
    const v = row[side];
    const shown = side === 'a' ? row.a_display : row.b_display;
    if (v === null || shown === '—') return UNKNOWN[row.key] ?? NOT_LISTED;
    if (row.key === 'launched_on' && typeof v === 'string') return formatDate(v);
    if (row.key === 'from_price')
      return v === 0 ? 'None listed' : `${formatPrice(Number(v))} a month`;
    return shown;
  };
  // Every store we count is hand-picked, so "curated" repeats "stores".
  const rows: FactRow[] = cmp.matrix
    .filter((r) => r.key !== 'curated')
    .map((r) => ({
      label: LABELS[r.key] ?? r.label,
      a: cell(r, 'a'),
      b: cell(r, 'b'),
    }));
  if (cmp.apps) {
    const { a, b } = cmp.apps;
    rows.push({
      label: 'Lists a connection to',
      a: listOr(a.app.works_with, NOT_LISTED, 10),
      b: listOr(b.app.works_with, NOT_LISTED, 10),
    });
  } else {
    const { a, b } = cmp.themes!;
    const current = (t: typeof a) => t.theme_store?.version ?? NOT_LISTED;
    rows.push(
      { label: 'Current version on the Theme Store', a: current(a), b: current(b) },
      {
        label: 'Presets',
        a: listOr(
          a.presets.map((p) => p.name),
          NOT_LISTED,
          10,
        ),
        b: listOr(
          b.presets.map((p) => p.name),
          NOT_LISTED,
          10,
        ),
      },
    );
  }
  return rows;
}
