/**
 * What an alternatives page says: each option next to the original, and the reasons someone may
 * be looking, kept to facts we hold (price, a missing free plan, rating, Shopify's badge).
 */
import type { Alternatives, AppListItem, ThemeListItem } from '~/server/api/v1/types';
import { formatCount, formatPrice, pluralize } from '~/lib/format';
import type { PriceModel } from '~/lib/listing';
import {
  appPriceTicket,
  appReasons,
  listFactSet,
  MIN_REVIEWS,
  themeListFactSet,
  themeReasons,
  type AppFactSet,
  type Reason,
  type ReasonKey,
  type ThemeFactSet,
} from './verdict';
import { joinAnd, sharePct } from './words';

export interface Option {
  slug: string;
  name: string;
  href: string;
  app: AppListItem | null;
  theme: ThemeListItem | null;
  /** The App Store's own category (apps). */
  listedUnder: string | null;
  /** Null when no price is listed. */
  ticket: string | null;
  /** How the listing describes it (apps). */
  tagline: string | null;
  rating: string | null;
  use: string;
  stores: number;
  sharedStores: number;
  /** Where it beats the original. */
  better: Reason[];
  /** "Klaviyo still has the better rating": what you would give up. */
  still: string | null;
  /** Themes: why it counts as close. */
  close: string | null;
  compareHref: string | null;
  facts: AppFactSet | ThemeFactSet;
}

const KEEPS: Partial<Record<ReasonKey, string>> = {
  rating: 'the better rating',
  reviews: 'far more reviews',
  rated: 'a rating to go by',
  badge: 'Shopify’s quality badge',
  presets: 'more presets',
};
const keeps = (name: string, reasons: readonly Reason[]) => {
  const has = reasons
    .flatMap((r) =>
      r.key === 'price'
        ? /free plan/.test(r.want)
          ? 'a free plan'
          : 'the lower price'
        : (KEEPS[r.key] ?? []),
    )
    .slice(0, 3);
  return has.length > 0 ? `${name} still has ${joinAnd(has)}.` : null;
};

/** The job is the same for the whole page, so "different jobs" is said by the grouping instead. */
const plain = (x: AppFactSet): AppFactSet => ({ ...x, listedUnder: null });

const CLOSE: Record<string, string> = {
  'same-vendor': 'maker',
  'similar-price': 'price',
  'shared-apps': 'the apps around it',
};

export function originalFacts(alt: Alternatives): AppFactSet | ThemeFactSet {
  return alt.app
    ? listFactSet(alt.app, alt.original.price_model ?? 'unknown', alt.original.listed_under, [])
    : themeListFactSet(alt.theme!, []);
}

export function options(alt: Alternatives): Option[] {
  const own = originalFacts(alt);
  return alt.items.flatMap((i): Option[] => {
    const base = {
      listedUnder: i.listed_under,
      sharedStores: i.shared_stores,
      compareHref: i.compare_available ? i.compare_href : null,
    };
    const use = (u: AppListItem['usage']) =>
      `${formatCount(u.stores)} ${u.stores === 1 ? 'store' : 'stores'} (${sharePct(u.share)})`;
    if (i.app && alt.app) {
      const facts = listFactSet(i.app, i.price_model ?? 'unknown', i.listed_under, i.only_here);
      const mine = own as AppFactSet;
      return [
        {
          ...base,
          slug: i.app.slug,
          name: facts.name,
          href: i.app.href,
          app: i.app,
          theme: null,
          ticket: facts.model === 'unknown' ? null : appPriceTicket(facts),
          tagline: i.app.tagline,
          rating:
            i.app.rating === null
              ? null
              : `${i.app.rating.toFixed(1)} from ${formatCount(i.app.reviews ?? 0)}`,
          use: use(i.app.usage),
          stores: i.app.usage.stores,
          better: appReasons(plain(facts), plain(mine)).slice(0, 2),
          still: keeps(mine.name, appReasons(plain(mine), plain(facts))),
          close: null,
          facts,
        },
      ];
    }
    if (i.theme && alt.theme) {
      const facts = themeListFactSet(i.theme, i.only_here);
      const mine = own as ThemeFactSet;
      const close = i.reasons.flatMap((r) => CLOSE[r] ?? []);
      return [
        {
          ...base,
          slug: i.theme.slug,
          name: i.theme.name,
          href: i.theme.href,
          app: null,
          theme: i.theme,
          ticket: i.theme.price.label,
          tagline: null,
          rating:
            facts.positivePct === null
              ? null
              : `${facts.positivePct}% positive of ${formatCount(facts.reviews ?? 0)}`,
          use: use(i.theme.usage),
          stores: i.theme.usage.stores,
          better: themeReasons(facts, mine).slice(0, 2),
          still: keeps(mine.name, themeReasons(mine, facts)),
          close: close.length > 0 ? `Close in ${joinAnd(close)}.` : null,
          facts,
        },
      ];
    }
    return [];
  });
}

/** An app on this many of our stores, or with this many reviews, is safe to name as a pick. */
const PROVEN_STORES = 5;
const PROVEN_REVIEWS = 100;

/** Most stores on the smaller of the two run both: they work side by side more than they compete. */
export const runTogether = (o: Option, originalStores: number): boolean => {
  const small = Math.min(o.stores, originalStores);
  return small >= 10 && o.sharedStores / small >= 0.5;
};

/**
 * The options worth weighing first: a strong reason to switch, real use, and stores that chose one
 * of the two rather than both. The first is the main alternative.
 */
export function byRivalry(opts: readonly Option[], originalStores: number): Option[] {
  const score = (o: Option) =>
    (o.better[0]?.weight ?? 0) +
    (o.compareHref ? 10 : 0) -
    (o.stores < PROVEN_STORES && (o.app?.reviews ?? PROVEN_REVIEWS) < PROVEN_REVIEWS ? 40 : 0) +
    Math.log2(o.stores + 1) * 4 -
    (o.sharedStores / Math.max(1, Math.min(o.stores, originalStores))) * 50;
  return [...opts].filter((o) => o.stores > 0).sort((p, q) => score(q) - score(p));
}

// ---------------------------------------------------------------------------------------------
// Reasons to look
// ---------------------------------------------------------------------------------------------
export interface LookingFor {
  key: 'price' | 'free' | 'rating' | 'features' | 'badge' | 'use' | 'maker';
  title: string;
  /** The fact about the original. */
  now: string;
  /** The pick first, then up to two more. */
  picks: Array<{ option: Option; fact: string }>;
}
const real = (m: PriceModel) => m === 'free' || m === 'freemium';
const possessive = (name: string) => (/s$/i.test(name) ? `${name}’` : `${name}’s`);

export function lookingFor(alt: Alternatives, opts: readonly Option[]): LookingFor[] {
  const all = (alt.app ? appLooking(alt, opts) : themeLooking(alt, opts)).filter(
    (l) => l.picks.length > 0,
  );
  // Use is the fallback: with three better reasons it only repeats one of their picks.
  const others = all.filter((l) => l.key !== 'use');
  const named = new Set(others.map((l) => l.picks[0]!.option.slug));
  const out =
    others.length >= 3 && all.some((l) => l.key === 'use' && named.has(l.picks[0]!.option.slug))
      ? others
      : all;
  return out.slice(0, 4);
}

/** The free plan or free theme to start on: close to the original, well rated, really in use. */
export function bestFree(alt: Alternatives, opts: readonly Option[]): Option | null {
  const own = alt.app?.usage.stores ?? alt.theme?.usage.stores ?? 0;
  const near = (o: Option) =>
    Number(!!alt.original.listed_under && o.listedUnder === alt.original.listed_under);
  const [best] = opts
    .filter((o) =>
      o.app
        ? !runTogether(o, own) &&
          real((o.facts as AppFactSet).model) &&
          (o.app.rating ?? 0) >= 4 &&
          (o.app.reviews ?? 0) >= 50
        : o.theme?.price.cents === 0,
    )
    .sort(
      (p, q) =>
        near(q) - near(p) ||
        Number(q.stores >= PROVEN_STORES) - Number(p.stores >= PROVEN_STORES) ||
        (q.app?.rating ?? 0) - (p.app?.rating ?? 0) ||
        q.stores - p.stores,
    );
  return best ?? null;
}

function appLooking(alt: Alternatives, opts: readonly Option[]): LookingFor[] {
  const me = originalFacts(alt) as AppFactSet;
  // Closest jobs first: an app for the same job beats a slightly better number elsewhere. Then the
  // ones with some track record: the lowest price in the list may belong to an app nobody runs.
  const near = (o: Option) => Number(!!me.listedUnder && o.listedUnder === me.listedUnder);
  const proven = (o: Option) => {
    const f = o.facts as AppFactSet;
    return Number(
      (f.stores >= PROVEN_STORES || (f.reviews ?? 0) >= PROVEN_REVIEWS) &&
        (f.rating === null || f.rating >= 4),
    );
  };
  // Stores that run both did not leave one for the other.
  const apart = opts.filter((o) => !runTogether(o, me.stores));
  const pool = apart.length >= 2 ? apart : opts;
  const pick = (
    keep: (f: AppFactSet, o: Option) => boolean,
    order: (p: AppFactSet, q: AppFactSet) => number,
    fact: (f: AppFactSet) => string,
    first: (f: AppFactSet) => number = () => 0,
  ) =>
    pool
      .filter((o) => keep(o.facts as AppFactSet, o))
      .sort(
        (p, q) =>
          first(q.facts as AppFactSet) - first(p.facts as AppFactSet) ||
          near(q) - near(p) ||
          proven(q) - proven(p) ||
          order(p.facts as AppFactSet, q.facts as AppFactSet),
      )
      .slice(0, 3)
      .map((option) => ({ option, fact: fact(option.facts as AppFactSet) }));
  const from = (f: AppFactSet) => `${formatPrice(f.fromCents)} a month`;
  const out: LookingFor[] = [];
  if (me.fromCents) {
    const free = me.model === 'freemium';
    out.push({
      key: 'price',
      title: 'To pay less',
      now: `${me.name} starts at ${formatPrice(me.fromCents)} a month${free ? ' after its free plan' : ''}.`,
      picks: pick(
        // Who has a free plan now does not pay less without one.
        (f) =>
          f.model === 'free' ||
          (!!f.fromCents && f.fromCents < me.fromCents! && (!free || real(f.model))),
        (p, q) => (p.model === 'free' ? 0 : p.fromCents!) - (q.model === 'free' ? 0 : q.fromCents!),
        (f) =>
          f.model === 'free'
            ? 'free, no paid plan listed'
            : real(f.model)
              ? `free plan, then ${from(f)}`
              : `from ${from(f)}`,
      ),
    });
  }
  if (me.model === 'paid' || me.model === 'limited')
    out.push({
      key: 'free',
      title: 'To start free',
      now:
        me.model === 'paid'
          ? `${me.name} has no free plan.`
          : `The free plan of ${me.name} is only for trying it out.`,
      picks: pick(
        (f) => real(f.model),
        (p, q) => q.stores - p.stores,
        (f) => (f.model === 'free' ? 'free, no paid plan listed' : `free plan, then ${from(f)}`),
        // A free plan in front of a much higher price is no way to start small.
        (f) => (f.model === 'free' ? 2 : Number(!me.fromCents || f.fromCents! <= me.fromCents * 2)),
      ),
    });
  if (me.rating !== null)
    out.push({
      key: 'rating',
      title: 'For a better rating',
      now: `${me.name} has ${me.rating.toFixed(1)} from ${formatCount(me.reviews ?? 0)} reviews.`,
      picks: pick(
        (f) => f.rating !== null && f.rating > me.rating! && (f.reviews ?? 0) >= MIN_REVIEWS,
        (p, q) => q.rating! - p.rating! || q.reviews! - p.reviews!,
        (f) => `${f.rating!.toFixed(1)} from ${formatCount(f.reviews ?? 0)} reviews`,
      ),
    });
  out.push({
    key: 'features',
    title: 'For something it does not list',
    now: `Named in the other App Store listing and not in ${possessive(me.name)}.`,
    picks: pick(
      (f, o) => f.onlyHere.length > 0 && (near(o) === 1 || !me.listedUnder),
      (p, q) => q.onlyHere.length - p.onlyHere.length || q.stores - p.stores,
      (f) => joinAnd(f.onlyHere.slice(0, 2)),
    ),
  });
  if (me.badge === false)
    out.push({
      key: 'badge',
      title: 'For Shopify’s quality badge',
      now: `${me.name} is not marked Built for Shopify.`,
      picks: pick(
        (f, o) => f.badge === true && (near(o) === 1 || !me.listedUnder),
        (p, q) => q.stores - p.stores,
        (f) => `Built for Shopify, on ${pluralize(f.stores, 'store')}`,
      ),
    });
  out.push({
    key: 'use',
    title: 'For what other stores run',
    now: `We found ${me.name} on ${formatCount(me.stores)} of ${formatCount(me.scanned)} stores.`,
    picks: pool
      .filter((o) => o.stores >= PROVEN_STORES)
      .sort((p, q) => q.stores - p.stores)
      .slice(0, 3)
      .map((option) => ({ option, fact: `on ${pluralize(option.stores, 'store')}` })),
  });
  return out;
}

function themeLooking(alt: Alternatives, opts: readonly Option[]): LookingFor[] {
  const me = originalFacts(alt) as ThemeFactSet;
  const pick = (
    keep: (f: ThemeFactSet) => boolean,
    order: (p: ThemeFactSet, q: ThemeFactSet) => number,
    fact: (f: ThemeFactSet) => string,
  ) =>
    opts
      .filter((o) => keep(o.facts as ThemeFactSet))
      .sort((p, q) => order(p.facts as ThemeFactSet, q.facts as ThemeFactSet))
      .slice(0, 3)
      .map((option) => ({ option, fact: fact(option.facts as ThemeFactSet) }));
  const price = (f: ThemeFactSet) =>
    f.priceCents === 0
      ? 'free'
      : f.priceCents
        ? `${formatPrice(f.priceCents)}, once`
        : 'price not listed';
  const out: LookingFor[] = [];
  if (me.priceCents)
    out.push({
      key: 'price',
      title: 'To pay less',
      now: `${me.name} costs ${formatPrice(me.priceCents)}, once.`,
      picks: pick(
        (f) => f.priceCents !== null && f.priceCents < me.priceCents!,
        (p, q) => p.priceCents! - q.priceCents! || q.stores - p.stores,
        price,
      ),
    });
  if (me.positivePct !== null)
    out.push({
      key: 'rating',
      title: 'For better reviews',
      now: `${me.positivePct}% of the ${formatCount(me.reviews ?? 0)} Theme Store reviews of ${me.name} are positive.`,
      picks: pick(
        (f) =>
          f.positivePct !== null &&
          f.positivePct > me.positivePct! &&
          (f.reviews ?? 0) >= MIN_REVIEWS,
        (p, q) => q.positivePct! - p.positivePct! || q.reviews! - p.reviews!,
        (f) => `${f.positivePct}% positive of ${formatCount(f.reviews ?? 0)}`,
      ),
    });
  if (me.vendor)
    out.push({
      key: 'maker',
      title: 'For another by the same maker',
      now: `${me.name} is made by ${me.vendor}.`,
      picks: pick(
        (f) => f.vendor === me.vendor,
        (p, q) => q.stores - p.stores,
        price,
      ),
    });
  out.push({
    key: 'use',
    title: 'For what other stores run',
    now: `We found ${me.name} on ${formatCount(me.stores)} of ${formatCount(me.scanned)} stores.`,
    picks: pick(
      (f) => f.stores >= PROVEN_STORES,
      (p, q) => q.stores - p.stores,
      (f) => `on ${pluralize(f.stores, 'store')}`,
    ),
  });
  return out;
}
