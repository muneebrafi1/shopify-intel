/**
 * What a store does differently from the stores we picked in its industry: jobs it leaves out that
 * most of them fill, jobs it fills that few of them do, and apps it uses where the others agree on
 * another. Every line is a count from getInsights next to what we found on the store. When nothing
 * is unusual it says so with the choices it shares with the rest.
 */
import type { InsightJob, Insights, StoreDetail } from '~/server/api/v1/types';
import { appForJob, joinList, jobWords } from './words';

export interface Finding {
  kind: 'missing' | 'rare' | 'other' | 'same';
  title: string;
  text: string;
  /** The share of the industry the line is about, 0..1: the thick part of its rule. */
  share: number;
  href: string;
  linkLabel: string;
}
export interface Standout {
  findings: Finding[];
  /** How many apps it runs next to a typical store of its kind. */
  count: string;
}

/** Below this many stores a share says little. */
const MIN_SAMPLE = 30;
/** Jobs whose apps often leave no trace, or that say little about how a store sells. */
const QUIET = new Set(['privacy-and-security', 'analytics', 'seo-and-speed', 'store-design']);
const pct = (n: number) => `${Math.round(n * 100)}%`;

/** "Glossier runs 6 apps we can detect. A typical one of the 89 beauty stores we picked runs 8." */
export function appCountLine(title: string, total: number, median: number, one: string): string {
  const usual = Math.round(median);
  const mine =
    total === 0
      ? `We found no apps we recognize on ${title}`
      : `${title} runs ${total === 1 ? 'one app' : `${total} apps`} we can detect`;
  if (total > 0 && total === usual)
    return `${mine}, the same number as a typical ${one} we picked.`;
  return `${mine}. A typical ${one} we picked runs ${usual}.`;
}

export function standout(
  title: string,
  detail: Pick<StoreDetail, 'apps'>,
  insights: Insights,
  /** "beauty stores" */
  here: string,
  max = 4,
): Standout | null {
  if (insights.sample.stores < MIN_SAMPLE) return null;
  const count = appCountLine(
    title,
    detail.apps.total,
    insights.apps_per_store.median,
    here.replace(/stores$/, 'store'),
  );
  const mine = new Map(
    detail.apps.groups.flatMap((g) => (g.category ? [[g.category.slug, g.apps] as const] : [])),
  );
  const filled = (j: InsightJob) => mine.get(j.category.slug) ?? [];
  const leaderOf = (j: InsightJob) => {
    const [a, b] = j.apps;
    return a && a.stores >= 5 && a.stores >= 1.5 * (b?.stores ?? 0) ? a : null;
  };

  const missing: Finding[] = insights.jobs
    .filter((j) => !QUIET.has(j.category.slug) && j.share >= 0.45 && filled(j).length === 0)
    .map((j) => {
      const words = jobWords(j.category);
      const top = j.apps.slice(0, 2).map((a) => a.app.short_name);
      return {
        kind: 'missing' as const,
        title: `No ${words.app.replace(/^an? /, '')} that we recognize`,
        text: `${pct(j.share)} of ${here} run one, most often ${joinList(top)}.`,
        share: j.share,
        href: j.category.href,
        linkLabel: `See ${words.title.toLowerCase()} apps`,
      };
    });

  const rare: Finding[] = insights.jobs
    .filter((j) => !QUIET.has(j.category.slug) && j.share <= 0.3 && filled(j).length > 0)
    .sort((a, b) => a.share - b.share)
    .map((j) => {
      const words = jobWords(j.category);
      return {
        kind: 'rare' as const,
        title: appForJob(
          joinList(
            filled(j)
              .slice(0, 2)
              .map((a) => a.short_name),
          ),
          words.use,
        ),
        text: `${j.share <= 0.2 ? 'Only ' : ''}${pct(j.share)} of ${here} run ${words.app}.`,
        share: j.share,
        href: filled(j)[0]!.href,
        linkLabel: `See ${filled(j)[0]!.short_name}`,
      };
    });

  const other: Finding[] = insights.jobs.flatMap((j) => {
    const leader = leaderOf(j);
    const apps = filled(j);
    // Only where the others really agree on one app.
    if (QUIET.has(j.category.slug) || !leader || leader.share < 0.25 || apps.length === 0)
      return [];
    if (apps.some((a) => a.slug === leader.app.slug)) return [];
    const app = apps[0]!;
    const seen = j.apps.find((a) => a.app.slug === app.slug);
    return [
      {
        kind: 'other' as const,
        title: `${appForJob(app.short_name, jobWords(j.category).use)}, not ${leader.app.short_name}`,
        text: `${pct(leader.share)} of ${here} run ${leader.app.short_name}${seen ? `, ${pct(seen.share)} run ${app.short_name}` : ''}.`,
        share: leader.share,
        href: app.href,
        linkLabel: `See ${app.short_name}`,
      },
    ];
  });

  const same: Finding[] = insights.jobs.flatMap((j) => {
    const leader = leaderOf(j);
    if (QUIET.has(j.category.slug) || !leader || leader.share < 0.15) return [];
    if (!filled(j).some((a) => a.slug === leader.app.slug)) return [];
    return [
      {
        kind: 'same' as const,
        title: `${appForJob(leader.app.short_name, jobWords(j.category).use)}, the usual choice`,
        text: `${pct(leader.share)} of ${here} run it too, more than any other app for this.`,
        share: leader.share,
        href: leader.app.href,
        linkLabel: `See ${leader.app.short_name}`,
      },
    ];
  });

  // One of each kind first, then the rest: a list of four things it lacks says less.
  const kinds = [other, missing, rare];
  const findings: Finding[] = [];
  for (let i = 0; findings.length < max && kinds.some((k) => k.length > i); i++)
    for (const k of kinds) if (k[i] && findings.length < max) findings.push(k[i]!);
  for (const f of same) if (findings.length < Math.min(max, 3)) findings.push(f);
  return { findings, count };
}
