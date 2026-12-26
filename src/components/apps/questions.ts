/**
 * The questions people type about an app or a kind of app, answered from its listing and our
 * count. A question is left out when the data cannot answer it, and the wording follows the facts,
 * so two pages rarely read the same. Pure functions, tested in tests/unit/app-fit.test.ts.
 */
import { formatCount, formatPrice, pluralize } from '../../lib/format.ts';
import type { Question } from '../../lib/seo.ts';
import type {
  AppCategoryDetail,
  AppDetail,
  AppListItem,
  AppUsage,
} from '../../server/api/v1/types.ts';
import { industryWord } from '../compare/words.ts';
import { median, strongIn } from './fit.ts';
import { listNames, pctShort } from './helpers.ts';
import type { Job } from './jobs.ts';
import { freePlanLine, hasFreePlan, priceKnown, type Pick, type PickKey } from './picks.ts';

const n = formatCount;
const monthly = (cents: number) => `${formatPrice(cents)} a month`;
const from = (a: { pricing: AppListItem['pricing'] }) =>
  a.pricing.from_cents && a.pricing.from_cents > 0 ? a.pricing.from_cents : null;
const stars = (a: AppListItem) =>
  `${a.rating!.toFixed(1)} from ${n(a.reviews ?? 0)} App Store reviews`;

/** Another app for the same job and what speaks for it (compare/alternatives.ts, `Option`). */
export interface Rival {
  name: string;
  href: string;
  compareHref: string | null;
  better: readonly { want: string; fact: string }[];
  still: string | null;
}

export function appQuestions({
  detail,
  usage,
  job,
  rivals,
  free: gratis,
}: {
  detail: AppDetail;
  usage: AppUsage | null;
  job: Job | null;
  rivals: readonly Rival[];
  /** The best rated other app for the job with a free plan. */
  free: AppListItem | null;
}): Question[] {
  const { app } = detail;
  const name = app.short_name;
  const paid = from(app);
  const free = hasFreePlan(app.pricing);
  const out: Question[] = [];

  // ---- What it costs ----
  const freePlan = app.plans.find((p) => p.price_cents === 0);
  const line = free && freePlan ? freePlanLine(freePlan.features) : null;
  const trial = app.pricing.trial_days ? ` with a ${app.pricing.trial_days}-day free trial` : '';
  const ladder = app.plans.filter((p) => p.period === 'month' && (p.price_cents ?? 0) > 0);
  const top = Math.max(0, ...ladder.map((p) => p.price_cents!));
  const highest =
    ladder.length >= 3 && top > (paid ?? 0) ? ` The highest listed plan is ${monthly(top)}.` : '';
  if (free)
    out.push({
      q: `Is ${name} free?`,
      a: paid
        ? `It has a free plan${line ? `, which covers “${line}”` : ''}. Paid plans start at ${monthly(paid)}${trial}.${highest}`
        : `Its App Store listing shows a free plan and no paid one${line ? `. The plan covers “${line}”` : ''}. Fees outside the listing, such as a share of sales, would not show there.`,
    });
  else if (paid)
    out.push({
      q: `Does ${name} have a free plan?`,
      a: `No. Its App Store listing starts at ${monthly(paid)}${trial}.${highest}`,
    });
  else if (app.pricing.free_to_install)
    out.push({
      q: `How much does ${name} cost?`,
      a: `The App Store lists it as “Free to install” and shows no plans. That wording is used when charges can come outside the listing, so ask ${app.developer ?? 'the maker'} for the full price.`,
    });

  // ---- Who uses it ----
  const { stores, denominator, share } = app.usage;
  if (stores > 0) {
    const known = detail.stores.items.slice(0, 3).map((r) => r.store.display_name);
    out.push({
      q: `How many stores use ${name}?`,
      a: `We found it on ${n(stores)} of the ${n(denominator)} Shopify stores we picked by hand, or ${pctShort(share)}${known.length === 3 && stores > 3 ? `, including ${listNames(known)}` : ''}. Our list leans toward well-known brands, so read it as what they choose, not as a count of all Shopify stores.`,
    });
  }
  const strong = strongIn(usage, 3);
  if (strong.length && usage)
    out.push({
      q: `What kind of stores use ${name}?`,
      a: `It is most common among ${listNames(strong.map((i) => `${industryWord(i.industry.slug, i.industry.name)} stores (${pctShort(i.share)})`))}. Across all the stores we checked the share is ${pctShort(usage.share)}.`,
    });

  // ---- Against the others ----
  const rival = rivals.find((r) => r.compareHref);
  if (rival?.compareHref)
    out.push({
      q: `Is ${name} better than ${rival.name}?`,
      a: rival.better[0]
        ? `It depends on what you need. ${rival.name} is the one to look at if you want ${rival.better[0].want}.${rival.still ? ` ${rival.still}` : ''}`
        : `On the numbers we hold, yes: we found nothing on price, rating or use that puts ${rival.name} ahead.${rival.still ? ` ${rival.still}` : ''}`,
      href: rival.compareHref,
      linkLabel: `${name} and ${rival.name} side by side`,
    });
  if (gratis)
    out.push({
      q: `What is the best free alternative to ${name}?`,
      a: `Of the ${job ? job.plural : 'apps for the same job'} with a free plan, ${gratis.short_name} is rated best: ${stars(gratis)}.${from(gratis) ? ` Its paid plans start at ${monthly(from(gratis)!)}.` : ''}`,
      href: `/alternatives/${app.slug}`,
      linkLabel: `All ${name} alternatives`,
    });

  // ---- What goes with it ----
  const next = detail.co_installed.filter((c) => c.stores >= 5 && c.share >= 0.08).slice(0, 3);
  if (next.length >= 2)
    out.push({
      q: `Which apps do stores use together with ${name}?`,
      a: `Most often ${next[0]!.app.short_name}, which is on ${pctShort(next[0]!.share)} of the stores that run ${name}. Then ${listNames(next.slice(1).map((c) => `${c.app.short_name} (${pctShort(c.share)})`))}.`,
    });
  return out.slice(0, 6);
}

export function jobQuestions({
  job,
  apps,
  detail,
  picks,
}: {
  job: Job;
  apps: readonly AppListItem[];
  detail: AppCategoryDetail;
  picks: readonly Pick[];
}): Question[] {
  const by = (key: PickKey) => picks.find((p) => p.key === key);
  const kind = job.one.replace(/^an? /, '');
  const [a, b, c] = apps.filter((x) => x.usage.stores > 0);
  const out: Question[] = [];
  if (a && b)
    out.push({
      q: `What is the most used ${kind} on Shopify?`,
      a: `On the stores we checked it is ${a.short_name}: ${n(a.usage.stores)} of the ${n(detail.stores)} stores that run ${job.one} use it. ${b.short_name} follows on ${n(b.usage.stores)}${c ? ` and ${c.short_name} on ${n(c.usage.stores)}` : ''}.`,
    });
  const free = by('free');
  if (free) {
    const plan = detail.free_plans.find((p) => p.app_slug === free.app.slug);
    const line = plan && freePlanLine(plan.features);
    const paid = from(free.app);
    out.push({
      q: `What is the best free ${kind} for Shopify?`,
      a: `${free.app.short_name}. It has a free plan${line ? ` (“${line}”)` : ''} and is rated ${stars(free.app)}.${paid ? ` Paid plans start at ${monthly(paid)}.` : ''}${free.next ? ` ${free.next.short_name} is next, rated ${free.next.rating!.toFixed(1)}.` : ''}`,
      href: free.app.href,
      linkLabel: `${free.app.short_name} in detail`,
    });
  }
  const prices = apps.flatMap((x) => from(x) ?? []);
  const mid = median(prices);
  const gratis = apps.filter((x) => priceKnown(x.pricing) && hasFreePlan(x.pricing)).length;
  if (prices.length >= 5 && mid)
    out.push({
      q: `How much does ${job.one} cost?`,
      a: `Of the ${n(prices.length)} with a listed price, half start at ${monthly(Math.round(mid))} or less. The lowest paid plan is ${formatPrice(Math.min(...prices))}, the highest entry price ${formatPrice(Math.max(...prices))}.${gratis ? ` ${pluralize(gratis, 'app has', 'apps have')} a free plan.` : ''}`,
    });
  const industries = detail.industries.filter((i) => i.sample >= 30);
  const ranked = [...industries].sort((x, y) => y.share - x.share);
  const [most, least] = [ranked[0], ranked.at(-1)];
  if (most && least && most !== least)
    out.push({
      q: `Do I need ${job.one}?`,
      a: `${pctShort(detail.share)} of the ${n(detail.denominator)} stores we checked run one. It depends on what you sell: ${pctShort(most.share)} of ${industryWord(most.industry.slug, most.industry.name)} stores do, against ${pctShort(least.share)} of ${industryWord(least.industry.slug, least.industry.name)} stores.`,
    });
  if (detail.stores >= 20 && detail.several / detail.stores >= 0.05)
    out.push({
      q: `Can you run two ${job.plural} at once?`,
      a: `Some stores do: ${n(detail.several)} of the ${n(detail.stores)} with ${job.one} run two or more. Check that they do not both add the same thing to your pages, because each one loads its own script.`,
    });
  return out.slice(0, 5);
}
