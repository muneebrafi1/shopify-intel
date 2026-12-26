/**
 * What an alternatives page says: each option next to the original, and the reasons someone may
 * be looking, kept to facts we hold (price, a missing free plan, rating, Shopify's badge).
 */
import type { Alternatives, AppListItem, ThemeListItem } from '~/server/api/v1/types';
import { formatCount, formatPrice } from '~/lib/format';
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

// ---------------------------------------------------------------------------------------------
// Reasons to look
// ---------------------------------------------------------------------------------------------
export interface LookingFor {
  key: 'price' | 'free' | 'rating' | 'badge' | 'use';
  title: string;
  /** The fact about the original. */
  now: string;
  picks: Array<{ option: Option; fact: string }>;
}
const real = (m: PriceModel) => m === 'free' || m === 'freemium';

export function lookingFor(alt: Alternatives, opts: readonly Option[]): LookingFor[] {
  const out = alt.app ? appLooking(alt, opts) : themeLooking(alt, opts);
  return out.filter((l) => l.picks.length > 0).slice(0, 4);
}

function appLooking(alt: Alternatives, opts: readonly Option[]): LookingFor[] {
  const me = originalFacts(alt) as AppFactSet;
  // Closest jobs first: an app for the same job beats a slightly better number elsewhere.
  const near = (o: Option) => Number(!!me.listedUnder && o.listedUnder === me.listedUnder);
  const pick = (
    keep: (f: AppFactSet) => boolean,
    order: (p: AppFactSet, q: AppFactSet) => number,
    fact: (f: AppFactSet) => string,
  ) =>
    opts
      .filter((o) => keep(o.facts as AppFactSet))
      .sort((p, q) => near(q) - near(p) || order(p.facts as AppFactSet, q.facts as AppFactSet))
      .slice(0, 3)
      .map((option) => ({ option, fact: fact(option.facts as AppFactSet) }));
  const from = (f: AppFactSet) =>
    f.model === 'free' ? 'no paid plan listed' : `from ${formatPrice(f.fromCents)} a month`;
  const out: LookingFor[] = [];
  if (me.fromCents)
    out.push({
      key: 'price',
      title: 'To pay less',
      now: `${me.name} starts at ${formatPrice(me.fromCents)} a month${me.model === 'freemium' ? ' after its free plan' : ''}.`,
      picks: pick(
        (f) => f.model === 'free' || (!!f.fromCents && f.fromCents < me.fromCents!),
        (p, q) => (p.model === 'free' ? 0 : p.fromCents!) - (q.model === 'free' ? 0 : q.fromCents!),
        from,
      ),
    });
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
        (f) => (f.model === 'free' ? 'listed as free' : `free plan, then ${from(f)}`),
      ),
    });
  if (me.rating !== null)
    out.push({
      key: 'rating',
      title: 'A better rating',
      now: `${me.name} has ${me.rating.toFixed(1)} from ${formatCount(me.reviews ?? 0)} reviews.`,
      picks: pick(
        (f) => f.rating !== null && f.rating > me.rating! && (f.reviews ?? 0) >= MIN_REVIEWS,
        (p, q) => q.rating! - p.rating! || q.reviews! - p.reviews!,
        (f) => `${f.rating!.toFixed(1)} from ${formatCount(f.reviews ?? 0)} reviews`,
      ),
    });
  if (me.badge === false)
    out.push({
      key: 'badge',
      title: 'Shopify’s quality badge',
      now: `${me.name} is not marked Built for Shopify.`,
      picks: pick(
        (f) => f.badge === true,
        (p, q) => q.stores - p.stores,
        (f) => `Built for Shopify, on ${formatCount(f.stores)} stores`,
      ),
    });
  out.push({
    key: 'use',
    title: 'What other stores run',
    now: `We found ${me.name} on ${formatCount(me.stores)} of ${formatCount(me.scanned)} stores.`,
    picks: pick(
      (f) => f.stores >= 5,
      (p, q) => q.stores - p.stores,
      (f) => `on ${formatCount(f.stores)} stores`,
    ),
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
  const out: LookingFor[] = [];
  if (me.priceCents)
    out.push({
      key: 'price',
      title: 'To pay less',
      now: `${me.name} costs ${formatPrice(me.priceCents)}, once.`,
      picks: pick(
        (f) => f.priceCents !== null && f.priceCents < me.priceCents!,
        (p, q) => p.priceCents! - q.priceCents!,
        (f) => (f.priceCents === 0 ? 'free' : formatPrice(f.priceCents)),
      ),
    });
  if (me.positivePct !== null)
    out.push({
      key: 'rating',
      title: 'Better reviews',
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
      key: 'free',
      title: 'More from the same maker',
      now: `${me.name} is made by ${me.vendor}.`,
      picks: pick(
        (f) => f.vendor === me.vendor,
        (p, q) => q.stores - p.stores,
        (f) =>
          f.priceCents === 0
            ? 'free'
            : f.priceCents
              ? formatPrice(f.priceCents)
              : 'price not listed',
      ),
    });
  out.push({
    key: 'use',
    title: 'What other stores run',
    now: `We found ${me.name} on ${formatCount(me.stores)} of ${formatCount(me.scanned)} stores.`,
    picks: pick(
      (f) => f.stores >= 5,
      (p, q) => q.stores - p.stores,
      (f) => `on ${formatCount(f.stores)} stores`,
    ),
  });
  return out;
}
