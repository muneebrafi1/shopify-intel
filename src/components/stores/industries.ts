/**
 * The 14 store industries: how to say them in a sentence, the store whose page stands for each
 * one, and the facts the hubs open with. Every number comes from getInsights.
 */
import type { InsightJob, Insights } from '~/server/api/v1/types';
import { LEADS } from './inputs';
import { jobWords } from './words';

/** "jewelry" stores, "pet" stores: the industry's own name, bent to go in front of "stores". */
const BEFORE_STORES: Record<string, string> = {
  apparel: 'apparel',
  'home-and-garden': 'home and garden',
  'food-and-drink': 'food and drink',
  beauty: 'beauty',
  jewelry: 'jewelry',
  'bags-and-accessories': 'bag and accessory',
  'health-and-wellness': 'health and wellness',
  'sports-and-outdoors': 'sports and outdoor',
  'kids-and-baby': 'kids and baby',
  footwear: 'footwear',
  'toys-and-hobbies': 'toy and hobby',
  pets: 'pet',
  activewear: 'activewear',
  electronics: 'electronics',
};
export const industryWord = (i: { slug: string; name: string }): string =>
  BEFORE_STORES[i.slug] ?? i.name.replace(/\s*&\s*/g, ' and ').toLowerCase();

/** What people type into a search engine; for page titles in search results only. */
const SEARCHED: Record<string, string> = { apparel: 'clothing', footwear: 'shoe' };
export const searchedWord = (i: { slug: string; name: string }): string =>
  SEARCHED[i.slug] ?? industryWord(i);

interface LeadStore {
  domain: string;
  display_name: string;
  preview: {
    image: { src: string; width: number; height: number; is_placeholder: boolean };
  } | null;
}
/** Industry slug → the store to picture it with. */
export function pickLeads<T extends LeadStore>(stores: readonly T[]): Map<string, T> {
  const byDomain = new Map(stores.map((s) => [s.domain, s]));
  const out = new Map<string, T>();
  for (const [slug, domains] of Object.entries(LEADS)) {
    const found = domains.flatMap((d) => byDomain.get(d) ?? []).filter((s) => s.preview);
    const best = found.find((s) => !s.preview!.image.is_placeholder) ?? found[0];
    if (best) out.set(slug, best);
  }
  return out;
}

/**
 * Jobs this industry fills clearly more or less often than all stores together: a gap of at least
 * seven points that is also at least a fifth of the usual share, on a base of twelve stores or
 * more. Largest gap first.
 */
export function jobDifferences(data: Insights, max = 5): InsightJob[] {
  const n = data.sample.stores;
  return data.jobs
    .filter((j) => {
      const gap = Math.abs(j.share - j.overall_share);
      const base = Math.max(j.stores, Math.round(j.overall_share * n));
      return gap >= 0.07 && gap >= j.overall_share * 0.2 && base >= 12;
    })
    .sort((a, b) => Math.abs(b.share - b.overall_share) - Math.abs(a.share - a.overall_share))
    .slice(0, max);
}

/** "2.7 times as common here" only when it is a clear, not a tiny, difference. */
export function timesAsCommon(t: {
  stores: number;
  share: number;
  overall_share: number;
}): number | null {
  if (t.stores < 4 || t.overall_share <= 0) return null;
  const times = t.share / t.overall_share;
  return times >= 1.5 ? Math.round(times * 10) / 10 : null;
}

/**
 * The one thing that sets this kind of store apart, in a sentence: the job with the widest gap to
 * all our stores. Null when nothing is clearly different.
 */
export function industryFinding(data: Insights, Here: string): string | null {
  const [job] = jobDifferences(data, 1);
  if (!job) return null;
  const pct = (n: number) => `${Math.round(n * 100)}%`;
  const { app } = jobWords(job.category);
  return job.share > job.overall_share
    ? `${pct(job.share)} of ${Here.toLowerCase()} run ${app}. Across all the stores we picked it is ${pct(job.overall_share)}.`
    : `Only ${pct(job.share)} of ${Here.toLowerCase()} run ${app}. Across all the stores we picked it is ${pct(job.overall_share)}.`;
}
