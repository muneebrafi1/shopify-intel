/**
 * The verdict on a pair, written by rules from facts we hold. Every reason says what you get and
 * the numbers behind it; a side with no reason stays empty instead of getting an invented one.
 *
 * Reasons complete the sentence "Pick X if you want ...". Weights only order them.
 */
import type { AppFacts, AppListItem, ComparisonDetail, ThemeListItem } from '~/server/api/v1/types';
import {
  PRICE_UNKNOWN,
  listingLines,
  planCounts,
  planLimit,
  topicLine,
  type PriceModel,
} from '~/lib/listing';
import { formatCount, formatPrice, pluralize } from '~/lib/format';
import { industryWord, jobWords, joinAnd, joinOr } from './words';

export type ReasonKey =
  | 'job'
  | 'price'
  | 'free-plan'
  | 'one-plan'
  | 'known-price'
  | 'rating'
  | 'rating-edge'
  | 'reviews'
  | 'rated'
  | 'use'
  | 'badge'
  | 'industry'
  | 'features'
  | 'works-with'
  | 'languages'
  | 'trial'
  | 'presets';

export interface Reason {
  key: ReasonKey;
  /** Completes "if you want ...". */
  want: string;
  /** The numbers, in a sentence. */
  fact: string;
  weight: number;
}

export interface IndustryCount {
  slug: string;
  name: string;
  /** Hand-picked stores in the industry. */
  stores: number;
  mine: number;
  theirs: number;
}

/** What the rules need to know about an app. Null means we do not know, never "no". */
export interface AppFactSet {
  name: string;
  stores: number;
  scanned: number;
  curated?: number;
  rating: number | null;
  reviews: number | null;
  badge: boolean | null;
  model: PriceModel;
  fromCents: number | null;
  trialDays: number | null;
  languages: number | null;
  /** The App Store's own category. */
  listedUnder: string | null;
  /** Our category slug: the job both sides are compared for. */
  jobSlug: string | null;
  onAppStore: boolean;
  /** Named in this listing and not in the other one. */
  onlyHere: readonly string[];
  /** The line of the listing that names each of them, in the same order. */
  quotes?: ReadonlyArray<string | null>;
  /** The cheapest paid plan, by name. */
  fromPlan?: string | null;
  /** Prices of the paid plans, low to high. */
  paidCents?: readonly number[];
  /** The feature lines of the free plan a live store can stay on. */
  freeLines?: readonly string[] | null;
  /** Popular apps it names a connection to and the other listing does not. */
  connects?: readonly string[];
}

export interface ThemeFactSet {
  name: string;
  vendor: string | null;
  stores: number;
  scanned: number;
  curated?: number;
  priceCents: number | null;
  positivePct: number | null;
  reviews: number | null;
  /** Listed on this Theme Store page and not on the other one. */
  onlyHere: readonly string[];
  presets: number;
}

/** Fewer ratings than this say little about an app. */
export const MIN_REVIEWS = 25;
const monthly = (cents: number) => `${formatPrice(cents)} a month`;
const n = formatCount;

// ---------------------------------------------------------------------------------------------
// Price wording
// ---------------------------------------------------------------------------------------------
/** "Free plan, then from $15 a month": one line for a price, whatever the listing shows. */
export function appPriceLine(x: { model: PriceModel; fromCents: number | null }): string {
  const from = x.fromCents ? monthly(x.fromCents) : null;
  switch (x.model) {
    case 'free':
      return 'Free, no paid plan listed';
    case 'install':
      return 'Free to install, no other price listed';
    case 'freemium':
      return `Free plan, then from ${from}`;
    case 'limited':
      return `From ${from}, free only to try it`;
    case 'paid':
      return `From ${from}, no free plan`;
    default:
      return PRICE_UNKNOWN;
  }
}
/** The same, short enough for a ticket: "Free, then $15/mo". */
export function appPriceTicket(x: { model: PriceModel; fromCents: number | null }): string {
  const from = x.fromCents ? `${formatPrice(x.fromCents)}/mo` : null;
  switch (x.model) {
    case 'free':
      return 'Free';
    case 'install':
      return 'Free to install';
    case 'freemium':
      return `Free, then ${from}`;
    case 'limited':
    case 'paid':
      return `From ${from}`;
    default:
      return PRICE_UNKNOWN;
  }
}
const freeStart = (m: PriceModel) => m === 'free' || m === 'freemium';

// ---------------------------------------------------------------------------------------------
// Rules
// ---------------------------------------------------------------------------------------------
function priceReason(x: AppFactSet, y: AppFactSet): Reason | null {
  const px = x.fromCents;
  const py = y.fromCents;
  const cheaper = !!px && !!py && px <= py * 0.9;
  if (x.model === 'free' && (y.model === 'freemium' || y.model === 'limited' || y.model === 'paid'))
    return {
      key: 'price',
      want: 'to pay nothing',
      fact:
        y.model === 'freemium'
          ? `Its listing shows no paid plan. ${y.name} has a free plan too, but charges from ${monthly(py!)} beyond it.`
          : `Its listing shows no paid plan. ${y.name} starts at ${monthly(py!)}.`,
      weight: y.model === 'freemium' ? 62 : 90,
    };
  if (freeStart(x.model) && (y.model === 'paid' || y.model === 'limited')) {
    const here = cheaper ? `; here paid plans start at ${formatPrice(px)}` : '';
    return {
      key: 'price',
      want: 'a free plan to start on',
      fact:
        y.model === 'limited'
          ? `${y.name} is free only to try it out, then costs from ${monthly(py!)}${here}.`
          : `${y.name} has none and starts at ${monthly(py!)}${here}.`,
      weight: 85,
    };
  }
  if (cheaper)
    return {
      key: 'price',
      want: 'the cheaper paid plan',
      fact:
        x.fromPlan && y.fromPlan
          ? `Paid plans start at ${monthly(px)} (${x.fromPlan}), against ${formatPrice(py)} (${y.fromPlan}).`
          : `Paid plans start at ${monthly(px)}, against ${monthly(py)}.`,
      weight: py >= px * 2 ? 80 : 56,
    };
  if (px && (y.model === 'install' || (y.model === 'unknown' && y.onAppStore)))
    return {
      key: 'known-price',
      want: 'to know the price before you install',
      fact:
        y.model === 'install'
          ? `Its listing shows plans from ${monthly(px)}. ${y.name} only says "Free to install", so ask what it charges.`
          : `Its listing shows plans from ${monthly(px)}. We found no price on ${possessive(y.name)} listing.`,
      weight: 44,
    };
  return null;
}

/** Both have a free plan: whose goes further, in the words of the two listings. */
function freePlanReason(x: AppFactSet, y: AppFactSet): Reason | null {
  if (!x.freeLines || !y.freeLines) return null;
  const [mine, theirs] = [planCounts(x.freeLines), planCounts(y.freeLines)];
  const unit = [...mine.keys()].find((u) => theirs.has(u));
  const line = (lines: readonly string[], u: string) =>
    lines.find((l) => planCounts([l]).has(u)) ?? null;
  const open =
    x.freeLines.find((l) =>
      /\bunlimited\b.*\b(orders|reviews|emails|contacts|pages|products|customers|requests)\b/i.test(
        l,
      ),
    ) ?? null;
  const [own, other] = unit
    ? mine.get(unit)! >= theirs.get(unit)! * 1.5
      ? [line(x.freeLines, unit), line(y.freeLines, unit)]
      : [null, null]
    : // No number in this one's free plan, and something unlimited: only against a real cap.
      open && mine.size === 0 && theirs.size > 0
      ? [open, line(y.freeLines, [...theirs.keys()][0]!)]
      : [null, null];
  if (!own || !other) return null;
  return {
    key: 'free-plan',
    want: 'more room on the free plan',
    fact: `Its free plan says “${own}”, ${possessive(y.name)} says “${other}”.`,
    weight: 57,
  };
}

/** One paid plan against a ladder of them: what you see is what a bigger store pays too. */
function onePlanReason(x: AppFactSet, y: AppFactSet): Reason | null {
  const [mine, theirs] = [x.paidCents ?? [], y.paidCents ?? []];
  const top = theirs[theirs.length - 1];
  if (mine.length !== 1 || theirs.length < 2 || !top || top < mine[0]! * 2) return null;
  return {
    key: 'one-plan',
    want: 'a single paid plan',
    fact: `It lists one, at ${monthly(mine[0]!)}. ${y.name} lists ${theirs.length}, up to ${monthly(top)}.`,
    weight: 42,
  };
}

function ratingReason(x: AppFactSet, y: AppFactSet): Reason | null {
  if (x.rating === null || !x.reviews || x.reviews < MIN_REVIEWS) return null;
  const mine = `${x.rating.toFixed(1)} from ${n(x.reviews)} reviews`;
  if (y.rating !== null && y.reviews !== null && y.reviews >= MIN_REVIEWS) {
    const gap = Math.round((x.rating - y.rating) * 10) / 10;
    if (gap >= 0.2)
      return {
        key: 'rating',
        want: 'the better rating',
        fact: `${mine} on the App Store, against ${y.rating.toFixed(1)} from ${n(y.reviews)}.`,
        weight: Math.min(90, 56 + gap * 30),
      };
    if (gap >= 0.1 && x.reviews >= 100 && y.reviews >= 100)
      return {
        key: 'rating-edge',
        want: 'a slightly better rating',
        fact: `${mine} on the App Store, against ${y.rating.toFixed(1)} from ${n(y.reviews)}.`,
        weight: 44,
      };
    if (gap > -0.2 && x.reviews >= 300 && x.reviews >= y.reviews * 3)
      return {
        key: 'reviews',
        want: 'more reviews to judge it by',
        fact: `${n(x.reviews)} on the App Store, against ${n(y.reviews)}. ${gap === 0 ? `Both score ${x.rating.toFixed(1)}` : `The scores are close: ${x.rating.toFixed(1)} and ${y.rating.toFixed(1)}`}.`,
        weight: 46,
      };
    return null;
  }
  if (x.rating < 4) return null;
  return {
    key: 'rated',
    want: 'a rating you can check',
    fact: !y.onAppStore
      ? `${mine}. ${y.name} has no App Store listing we could read a rating from.`
      : y.rating === null || !y.reviews
        ? `${mine}. We found no rating for ${y.name}.`
        : `${mine}. ${y.name} has only ${n(y.reviews)}.`,
    weight: 47,
  };
}

/** True when this side is on more stores in every industry where we found either. */
export const leadsEverywhere = (rows: readonly IndustryCount[]): boolean => {
  const found = rows.filter((r) => r.mine + r.theirs > 0);
  return found.length >= 8 && found.every((r) => r.mine > r.theirs);
};

function useReason(
  x: { name: string; stores: number; scanned: number },
  y: { name: string; stores: number },
  want: string,
  industries: readonly IndustryCount[],
): Reason | null {
  if (x.stores < 20 || x.stores < y.stores * 1.4) return null;
  const times = x.stores / Math.max(1, y.stores);
  return {
    key: 'use',
    want,
    fact: `We found it on ${n(x.stores)} of the ${n(x.scanned)} stores we checked, and ${y.name} on ${n(y.stores)}.${
      leadsEverywhere(industries) ? ' It leads in every industry.' : ''
    }`,
    weight: 48 + Math.min(26, Math.log2(times) * 9),
  };
}

/** Industries where this side is picked clearly more often than its overall use predicts. */
export function leanings(
  rows: readonly IndustryCount[],
  mineAll: number,
  theirsAll: number,
  minimum: number,
): IndustryCount[] {
  if (mineAll <= 0) return [];
  // How many of the two sides' stores you would expect to be mine.
  const expected = mineAll / Math.max(1, mineAll + theirsAll);
  return rows
    .filter((r) => {
      const both = r.mine + r.theirs;
      return (
        r.mine >= minimum &&
        r.mine - r.theirs >= minimum - 2 &&
        r.mine / both >= Math.min(0.95, expected + 0.1)
      );
    })
    .sort((p, q) => (q.mine - q.theirs) / q.stores - (p.mine - p.theirs) / p.stores);
}

function industryReason(
  name: string,
  rows: readonly IndustryCount[],
  mineAll: number,
  theirsAll: number,
  minimum: number,
): Reason | null {
  // Ahead everywhere is said once, with the use.
  if (leadsEverywhere(rows)) return null;
  const top = leanings(rows, mineAll, theirsAll, minimum).slice(0, 2);
  const first = top[0];
  if (!first) return null;
  const few = (count: number) => (count === 0 ? 'none' : n(count));
  const run = (count: number) => (count === 1 ? 'runs' : 'run');
  const word = (r: IndustryCount) => industryWord(r.slug, r.name);
  const second = top[1];
  const fact = `Of ${n(first.stores)} ${word(first)} stores, ${n(first.mine)} run it and ${few(first.theirs)} ${run(first.theirs)} ${name}.${
    second
      ? ` Of ${n(second.stores)} ${word(second)} stores, ${n(second.mine)} and ${few(second.theirs)}.`
      : ''
  }`;
  return {
    key: 'industry',
    want: `what ${joinAnd(top.map(word))} stores pick`,
    fact,
    // For the less used side this is often the best argument there is.
    weight: mineAll < theirsAll ? 58 : 45,
  };
}

/** Both filed on the App Store, under different categories: probably two different jobs. */
export function differentJobs(
  x: Pick<AppFactSet, 'listedUnder' | 'jobSlug'>,
  y: Pick<AppFactSet, 'listedUnder'>,
): boolean {
  // Pay-later messaging apps do one job but sit in three App Store categories.
  if (x.jobSlug === 'payments-and-bnpl') return false;
  return !!x.listedUnder && !!y.listedUnder && x.listedUnder !== y.listedUnder;
}

export function appReasons(
  x: AppFactSet,
  y: AppFactSet,
  industries: readonly IndustryCount[] = [],
): Reason[] {
  const out: Array<Reason | null> = [
    differentJobs(x, y)
      ? {
          key: 'job',
          want: jobWords(x.listedUnder!),
          fact: `That is where the App Store files it. ${y.name} is under ${y.listedUnder}.`,
          weight: 100,
        }
      : null,
    priceReason(x, y),
    freePlanReason(x, y),
    onePlanReason(x, y),
    ratingReason(x, y),
    useReason(x, y, 'the one more stores run', industries),
    industryReason(y.name, industries, x.curated ?? 0, y.curated ?? 0, 6),
    x.connects?.length
      ? {
          key: 'works-with',
          want: `a connection to ${joinAnd(x.connects.slice(0, 3))}`,
          fact: `Its App Store listing names ${x.connects.length > 1 ? 'them' : 'it'} under “Works with”. ${possessive(y.name)} leaves ${x.connects.length > 1 ? 'them' : 'it'} out, so ask there first.`,
          weight: 36,
        }
      : null,
    x.badge === true && y.badge === false
      ? {
          key: 'badge',
          want: 'Shopify’s own quality badge',
          fact: `It is marked Built for Shopify. ${y.name} is not.`,
          weight: 43,
        }
      : null,
    x.languages !== null &&
    y.languages !== null &&
    x.languages >= 5 &&
    y.languages > 0 &&
    x.languages >= y.languages * 3
      ? {
          key: 'languages',
          want: 'an app in more languages',
          fact: `Its listing names ${n(x.languages)} languages, ${possessive(y.name)} names ${n(y.languages)}.`,
          weight: 28,
        }
      : null,
    x.trialDays !== null && y.trialDays !== null && x.trialDays >= y.trialDays * 2
      ? {
          key: 'trial',
          want: 'a longer free trial',
          fact: `${n(x.trialDays)} days on paid plans, against ${n(y.trialDays)}.`,
          weight: 30,
        }
      : null,
  ];
  const reasons = out.filter((r): r is Reason => r !== null);
  return [...reasons, ...featureReasons(x, y, reasons.length <= 1)].sort(
    (p, q) => q.weight - p.weight,
  );
}

/**
 * What only this listing names. One reason for all of it, or one for each (with the line that
 * says so) when there is little else to go by.
 */
function featureReasons(x: AppFactSet, y: AppFactSet, apart: boolean): Reason[] {
  const top = x.onlyHere.slice(0, 3);
  if (top.length === 0) return [];
  const reason = (topics: readonly string[], quote: string | null | undefined, weight: number) => {
    const [them, these] = topics.length > 1 ? ['them', 'these'] : ['it', 'this'];
    return {
      key: 'features' as const,
      want: joinOr(topics),
      fact: quote
        ? `Its App Store listing says “${quote}”. ${possessive(y.name)} does not name ${these}.`
        : `Its App Store listing names ${them}, ${possessive(y.name)} does not.`,
      weight,
    };
  };
  if (!apart || !x.quotes || top.length === 1)
    return [reason(top, x.quotes?.[0], top.length > 1 ? 54 : 46)];
  const byLine = new Map<string, string[]>();
  top.forEach((t, i) => {
    const line = x.quotes![i] ?? '';
    byLine.set(line, [...(byLine.get(line) ?? []), t]);
  });
  return [...byLine].map(([line, topics], i) => reason(topics, line, 54 - i));
}

/** Theme features that can change a decision, most telling first, as someone would ask for them. */
const FEATURE_WORDS: ReadonlyArray<readonly [feature: string, words: string]> = [
  ['Sticky cart', 'a sticky cart'],
  ['Slide-out cart', 'a slide-out cart'],
  ['Quick view', 'quick view'],
  ['Countdown timer', 'a countdown timer'],
  ['Stock counter', 'a stock counter'],
  ['Promo popups', 'promo popups'],
  ['Product badges', 'product badges'],
  ['Pre-order', 'pre-orders'],
  ['Back-in-stock alert', 'back in stock alerts'],
  ['Trust badges', 'trust badges'],
  ['Before/after image slider', 'before and after sliders'],
  ['Image hotspot', 'image hotspots'],
  ['Combined listing', 'combined listings'],
  ['Quantity pricing', 'quantity pricing'],
  ['Quick order list', 'a quick order list'],
  ['Age verifier', 'an age check'],
  ['Infinite scroll', 'infinite scroll'],
  ['Product tabs', 'product tabs'],
  ['Recently viewed', 'recently viewed products'],
  ['Right-to-left', 'right-to-left languages'],
  ['Gift wrapping', 'gift wrapping'],
  ['Swatch filters', 'swatch filters'],
  ['Sign in with Shop', 'sign in with Shop'],
  ['In-menu promos', 'promos in the menu'],
];
const featureRank = new Map(FEATURE_WORDS.map(([f], i) => [f, i]));
/** The telling features first, the rest in page order. */
export const orderFeatures = (items: readonly string[]): string[] =>
  [...items].sort(
    (p, q) =>
      (featureRank.get(p) ?? FEATURE_WORDS.length) - (featureRank.get(q) ?? FEATURE_WORDS.length),
  );
const tellingFeatures = (items: readonly string[]): string[] =>
  FEATURE_WORDS.flatMap(([f, words]) => (items.includes(f) ? [words] : []));

export function themeReasons(
  x: ThemeFactSet,
  y: ThemeFactSet,
  industries: readonly IndustryCount[] = [],
): Reason[] {
  const px = x.priceCents;
  const py = y.priceCents;
  const top = tellingFeatures(x.onlyHere).slice(0, 3);
  const out: Array<Reason | null> = [
    px === 0 && py !== null && py > 0
      ? {
          key: 'price',
          want: 'to pay nothing',
          fact: `It is free. ${y.name} costs ${formatPrice(py)}, once.`,
          weight: 95,
        }
      : px && py && px < py
        ? {
            key: 'price',
            want: 'the lower price',
            fact: `${formatPrice(px)} once, against ${formatPrice(py)}.`,
            weight: py - px >= 5000 ? 70 : 42,
          }
        : null,
    x.positivePct !== null &&
    y.positivePct !== null &&
    (x.reviews ?? 0) >= 15 &&
    (y.reviews ?? 0) >= 15 &&
    x.positivePct - y.positivePct >= 5
      ? {
          key: 'rating',
          want: 'better reviews',
          fact: `${x.positivePct}% of its ${n(x.reviews!)} Theme Store reviews are positive, against ${y.positivePct}% of ${n(y.reviews!)}.`,
          weight: 55 + (x.positivePct - y.positivePct) / 2,
        }
      : null,
    top.length > 0
      ? {
          key: 'features',
          want: `${joinOr(top)} built in`,
          fact:
            x.onlyHere.length > top.length
              ? `Its Theme Store page lists these and ${pluralize(x.onlyHere.length - top.length, 'more feature')} that ${possessive(y.name)} does not.`
              : `Listed on its Theme Store page, not on ${possessive(y.name)}.`,
          weight: x.onlyHere.length >= 5 ? 74 : 50,
        }
      : null,
    useReason(x, y, 'the one more stores run', industries),
    industryReason(y.name, industries, x.curated ?? 0, y.curated ?? 0, 4),
    x.presets >= y.presets + 2
      ? {
          key: 'presets',
          want: 'more ready-made looks',
          fact: `It comes with ${n(x.presets)} preset styles, ${y.name} with ${n(y.presets)}.`,
          weight: 34,
        }
      : null,
  ];
  return out.filter((r): r is Reason => r !== null).sort((p, q) => q.weight - p.weight);
}

const possessive = (name: string) => (/s$/i.test(name) ? `${name}’` : `${name}’s`);

// ---------------------------------------------------------------------------------------------
// The two sides of a comparison as fact sets
// ---------------------------------------------------------------------------------------------
export type Side = 'a' | 'b';

/** The features of the free plan, when a live store can stay on it. */
const freeLines = (app: AppFacts, model: PriceModel) =>
  freeStart(model) ? (app.plans.find((p) => p.price_cents === 0)?.features ?? null) : null;
/** What the listing says the free plan covers: "Up to 500 orders". */
export const freePlanCovers = (cmp: ComparisonDetail, side: Side): string | null =>
  planLimit(freeLines(cmp.apps![side].app, cmp.price_models?.[side] ?? 'unknown') ?? []);

/** " gorgias chat support ": whole words, so "Omnise" is not found in "Omnisend". */
const words = (text: string) =>
  ` ${text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()} `;

/** Apps many stores of either side run that this listing names and the other one does not. */
function connections(cmp: ComparisonDetail, side: Side): string[] {
  const [mine, theirs] = [cmp.apps![side].app, cmp.apps![side === 'a' ? 'b' : 'a'].app];
  if (mine.works_with.length < 3 || theirs.works_with.length < 3) return [];
  // "350+ apps": the short list under "Works with" is then only a pick of them.
  if (listingLines(theirs).some((l) => /\d+\+ .*\b(apps|integrations|tools)\b/i.test(l))) return [];
  const lines = (app: AppFacts) => [...app.works_with, ...listingLines(app)].map(words);
  const [here, there] = [lines(mine), lines(theirs)];
  return cmp.stack
    .map((s) => s.app.short_name)
    .filter((name) => {
      const names = (l: string) => l.includes(words(name));
      return here.some(names) && !there.some(names);
    });
}

/** A line worth repeating: "POS" on its own says no more than the reason already does. */
const quoted = (line: string | null) =>
  line && line.length >= 12 ? line.replace(/\.+$/, '') : null;

export function appFactSet(cmp: ComparisonDetail, side: Side): AppFactSet {
  const app = cmp.apps![side].app;
  const model = cmp.price_models?.[side] ?? 'unknown';
  const paid = app.plans
    .filter((p) => (p.price_cents ?? 0) > 0)
    .sort((p, q) => p.price_cents! - q.price_cents!);
  const onlyHere = cmp.topics?.[side] ?? [];
  return {
    ...listFactSet(app, model, app.app_store_category, onlyHere),
    curated: cmp.curated[side],
    languages: app.languages.length || null,
    onAppStore: app.app_store_url !== null,
    quotes: onlyHere.map((t) => quoted(topicLine(listingLines(app), t))),
    fromPlan: paid[0]?.price_cents === app.pricing.from_cents ? (paid[0]?.name ?? null) : null,
    paidCents: paid.map((p) => p.price_cents!),
    freeLines: freeLines(app, model),
    connects: connections(cmp, side),
  };
}

/** The same facts from a list item (alternatives): no languages, no industries. */
export function listFactSet(
  app: AppListItem,
  model: PriceModel,
  listedUnder: string | null,
  onlyHere: readonly string[],
): AppFactSet {
  return {
    name: app.short_name,
    stores: app.usage.stores,
    scanned: app.usage.denominator,
    rating: app.rating,
    reviews: app.reviews,
    badge: app.built_for_shopify,
    model,
    fromCents: app.pricing.from_cents,
    trialDays: app.pricing.trial_days,
    languages: null,
    listedUnder,
    jobSlug: app.category?.slug ?? null,
    onAppStore: /App Store/.test(app.cta?.label ?? ''),
    onlyHere,
  };
}

export function themeFactSet(cmp: ComparisonDetail, side: Side): ThemeFactSet {
  const d = cmp.themes![side];
  const other = cmp.themes![side === 'a' ? 'b' : 'a'];
  const list = (t: typeof d) => t.theme_store?.features.flatMap((g) => g.items) ?? [];
  const theirs = new Set(list(other));
  // Without a feature list on both sides a missing feature means nothing.
  const comparable = list(d).length > 0 && theirs.size > 0;
  return {
    name: d.theme.name,
    vendor: d.theme.vendor,
    stores: d.theme.usage.stores,
    scanned: d.theme.usage.denominator,
    curated: cmp.curated[side],
    priceCents: d.theme.price.cents,
    positivePct: d.theme_store?.review_positive_pct ?? null,
    reviews: d.theme_store?.review_count ?? null,
    onlyHere: comparable ? [...new Set(list(d))].filter((f) => !theirs.has(f)) : [],
    presets: d.presets.length,
  };
}

/** A theme from a list (alternatives): its reviews, price and the features the caller compared. */
export function themeListFactSet(theme: ThemeListItem, onlyHere: readonly string[]): ThemeFactSet {
  return {
    name: theme.name,
    vendor: theme.vendor,
    stores: theme.usage.stores,
    scanned: theme.usage.denominator,
    priceCents: theme.price.cents,
    positivePct: theme.reviews?.positive_pct ?? null,
    reviews: theme.reviews?.count ?? null,
    onlyHere,
    presets: 0,
  };
}

export const industryRows = (cmp: ComparisonDetail, side: Side): IndustryCount[] =>
  cmp.industries.map((r) => ({
    slug: r.industry.slug,
    name: r.industry.name,
    stores: r.stores,
    mine: r[side],
    theirs: r[side === 'a' ? 'b' : 'a'],
  }));

// ---------------------------------------------------------------------------------------------
// Verdict
// ---------------------------------------------------------------------------------------------
export interface Verdict {
  /** jobs: they do different things. together: most stores of one run the other too. */
  shape: 'jobs' | 'together' | 'split' | 'one-sided' | 'even';
  /** One or two sentences: the short answer. */
  answer: string;
  a: Reason[];
  b: Reason[];
  /** What is the same on both sides, as clauses after "Both ...". */
  same: string[];
  /** Things to know before you trust the numbers. */
  watch: string[];
}

const DIMENSION: Partial<Record<ReasonKey, string>> = {
  price: 'price',
  'free-plan': 'free plan limits',
  rating: 'rating',
  reviews: 'number of reviews',
  use: 'use',
  badge: 'Shopify’s quality badge',
  languages: 'languages',
  trial: 'trial length',
};
const dims = (reasons: readonly Reason[], others: readonly Reason[] = []): string[] => {
  // One can have the free plan and the other the cheaper paid one: then say which is which.
  const split = others.some((r) => r.key === 'price');
  return reasons.flatMap((r) =>
    r.key === 'price' && split
      ? /free plan/.test(r.want)
        ? 'its free plan'
        : 'paid plan prices'
      : (DIMENSION[r.key] ?? []),
  );
};

/** The short answer from the reasons on each side; `same` is what both share. */
export function answerFor(
  a: string,
  b: string,
  ra: readonly Reason[],
  rb: readonly Reason[],
  same: string | null,
): { shape: Verdict['shape']; answer: string } {
  const both = same ? ` Both ${same}.` : '';
  if (ra.length === 0 && rb.length === 0)
    return { shape: 'even', answer: `Our numbers do not separate these two.${both}` };
  // Knowing one side's price, or a slightly longer trial, is not a lead.
  if ([...ra, ...rb].every((r) => r.weight < 48))
    return { shape: 'even', answer: `We hold too few comparable facts to call this one.${both}` };
  if (ra.length === 0 || rb.length === 0) {
    const [win, lose, reasons] = ra.length > 0 ? [a, b, ra] : [b, a, rb];
    const on = dims(reasons);
    return {
      shape: 'one-sided',
      answer: `${
        on.length > 0 ? `${win} is ahead on ${joinAnd(on)}` : `What we can compare leans to ${win}`
      }. We found no number that puts ${lose} ahead.${both}`,
    };
  }
  const [da, dB] = [dims(ra, rb), dims(rb, ra)];
  const otherwise = (name: string, [r, ...rest]: readonly Reason[]) => {
    if (!r) return '';
    if (r.key === 'features') {
      const wants = [r, ...rest].flatMap((x) => (x.key === 'features' ? x.want.split(' or ') : []));
      return `${name} is the one to look at if you want ${joinOr(wants.slice(0, 3))}.`;
    }
    const stores = r.key === 'industry' ? /^what (.+ stores) pick$/.exec(r.want)?.[1] : null;
    return stores
      ? `${name} is picked more often by ${stores}.`
      : `${name} is the one to look at if you want ${r.want}.`;
  };
  const claim =
    da.length > 0 && dB.length > 0
      ? `${a} is ahead on ${joinAnd(da)}, ${b} on ${joinAnd(dB)}.`
      : da.length > 0
        ? `${a} is ahead on ${joinAnd(da)}. ${otherwise(b, rb)}`
        : dB.length > 0
          ? `${b} is ahead on ${joinAnd(dB)}. ${otherwise(a, ra)}`
          : `Pick ${a} if you want ${ra[0]!.want}, ${b} if you want ${rb[0]!.want}.`;
  return { shape: 'split', answer: `${claim}${both}` };
}

const MAX_REASONS = 4;

export function verdict(cmp: ComparisonDetail): Verdict {
  return cmp.apps ? appVerdict(cmp) : themeVerdict(cmp);
}

function appVerdict(cmp: ComparisonDetail): Verdict {
  const x = appFactSet(cmp, 'a');
  const y = appFactSet(cmp, 'b');
  const a = appReasons(x, y, industryRows(cmp, 'a')).slice(0, MAX_REASONS);
  const b = appReasons(y, x, industryRows(cmp, 'b')).slice(0, MAX_REASONS);

  const same: string[] = [];
  // Only price and rating are worth repeating in the answer; `same` holds the rest too.
  if (x.model === y.model && x.fromCents === y.fromCents && x.model !== 'unknown') {
    if (x.model === 'free') same.push('are listed as free');
    else if (x.model === 'install') same.push('say "Free to install" and list no price');
    else if (x.model === 'freemium')
      same.push(`have a free plan and start at ${monthly(x.fromCents!)} after it`);
    else if (x.fromCents) same.push(`start at ${monthly(x.fromCents)}`);
  } else if (freeStart(x.model) && freeStart(y.model)) same.push('have a free plan');
  if (x.rating !== null && x.rating === y.rating && !!x.reviews && !!y.reviews)
    same.push(`are rated ${x.rating.toFixed(1)}`);
  if (x.badge !== null && x.badge === y.badge)
    same.push(x.badge ? 'are marked Built for Shopify' : 'lack the Built for Shopify badge');

  const both = cmp.shared_stores.total;
  const [small, big] = x.stores <= y.stores ? [x, y] : [y, x];
  const overlap = small.stores >= 10 ? both / small.stores : 0;

  const watch: string[] = [];
  if (small.stores < 10)
    watch.push(
      big.stores < 10
        ? `We found ${x.name} on ${n(x.stores)} and ${y.name} on ${n(y.stores)} of ${n(x.scanned)} stores, too few to learn from.`
        : `We found ${small.name} on only ${n(small.stores)} of ${n(x.scanned)} stores, too few to learn from.`,
    );
  if (overlap >= 0.2 && overlap < 0.5)
    watch.push(
      `It is not always one or the other: ${n(both)} of the ${n(small.stores)} stores on ${small.name} run ${big.name} too.`,
    );
  if (x.rating !== null && y.rating !== null && x.rating < 3.5 && y.rating < 3.5)
    watch.push(
      `Merchants rate both low on the App Store: ${x.rating.toFixed(1)} and ${y.rating.toFixed(1)} out of 5.`,
    );
  for (const s of [x, y])
    if (s.model === 'unknown')
      watch.push(
        s.onAppStore
          ? `We could not read a price from the listing of ${s.name}. That is a gap in what we hold, not a mark against it.`
          : `${s.name} has no App Store listing we could read, so its price and rating are missing here.`,
      );
  if (x.model === 'install' && y.model === 'install')
    watch.push(
      'The App Store says "Free to install" when charges can come outside the listing, so ask both for the full price.',
    );
  for (const s of [x, y]) {
    if (s.model === 'install' && x.model !== y.model)
      watch.push(
        `${s.name} is "Free to install". The App Store uses that line when charges can come outside the listing, so ask for the full price.`,
      );
    if (s.model === 'limited')
      watch.push(`The free plan of ${s.name} is only for trying it out, not for a live store.`);
  }

  if (differentJobs(x, y))
    return {
      shape: 'jobs',
      answer: `These may not be rivals. The App Store files ${x.name} under ${x.listedUnder} and ${y.name} under ${y.listedUnder}, so start from the job you need done.`,
      a,
      b,
      same,
      watch,
    };
  if (overlap >= 0.5)
    return {
      shape: 'together',
      answer: `You may not have to choose: ${n(both)} of the ${n(small.stores)} stores we found on ${small.name} run ${big.name} as well.`,
      a,
      b,
      same,
      watch,
    };
  return {
    ...answerFor(x.name, y.name, a, b, same.find((s) => !/Built for Shopify/.test(s)) ?? null),
    a,
    b,
    same,
    watch,
  };
}

function themeVerdict(cmp: ComparisonDetail): Verdict {
  const x = themeFactSet(cmp, 'a');
  const y = themeFactSet(cmp, 'b');
  const a = themeReasons(x, y, industryRows(cmp, 'a')).slice(0, MAX_REASONS);
  const b = themeReasons(y, x, industryRows(cmp, 'b')).slice(0, MAX_REASONS);
  const same: string[] = [];
  if (x.priceCents !== null && x.priceCents === y.priceCents)
    same.push(x.priceCents === 0 ? 'are free' : `cost ${formatPrice(x.priceCents)}`);
  if (x.vendor && x.vendor === y.vendor) same.push(`are made by ${x.vendor}`);

  const watch: string[] = [];
  const small = Math.min(x.stores, y.stores);
  if (small < 10)
    watch.push(
      `We found ${x.name} on ${n(x.stores)} and ${y.name} on ${n(y.stores)} of ${n(x.scanned)} stores, so read who uses them with care.`,
    );

  const free = x.priceCents === 0 ? x : y.priceCents === 0 ? y : null;
  const paid = free === x ? y : x;
  if (free && paid.priceCents) {
    const extra = paid.onlyHere.length;
    const reviews =
      paid.positivePct !== null && free.positivePct !== null
        ? ` ${paid.positivePct}% of its Theme Store reviews are positive, against ${free.positivePct}% for ${free.name}.`
        : '';
    return {
      shape: 'split',
      answer:
        `The question is whether ${paid.name} is worth ${formatPrice(paid.priceCents)} over ${free.name}, which is free. ${
          extra > 0 ? `It lists ${pluralize(extra, 'feature')} that ${free.name} does not.` : ''
        }${reviews}`.trim(),
      a,
      b,
      same,
      watch,
    };
  }
  return {
    ...answerFor(x.name, y.name, a, b, same.length ? joinAnd(same) : null),
    a,
    b,
    same,
    watch,
  };
}
