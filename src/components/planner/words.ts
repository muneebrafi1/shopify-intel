/** What the planner says: headings, questions and the search text, all worked out from the data. */
import type { Insights } from '~/server/api/v1/types';
import { formatCount } from '~/lib/format';
import type { Question } from '~/lib/seo';
import { percent } from '~/components/home/copy';
import { inWords } from '~/components/stores/words';
import { capitalize } from '~/components/themes/copy';
import type { JobPrices, PlannerJob } from './build';
import { chosen, cheapest, suggested } from './build';
import { dollars, firstPaid, freeStep, listed, money, totals } from './plan';

export const TITLE = 'Shopify app cost calculator: plan your store’s apps';

const middle = (xs: number[]): number | null => {
  const v = [...xs].sort((a, b) => a - b);
  return v.length ? v[Math.floor((v.length - 1) / 2)]! : null;
};

/** Questions people type, answered for all stores together. */
export function questions(
  all: Insights,
  jobs: readonly PlannerJob[],
  prices: readonly JobPrices[],
  average: number,
): Question[] {
  const n = formatCount(all.sample.stores);
  const picks = suggested(jobs, average);
  const lines = chosen(jobs, picks).map(({ app, cents }) => ({ ...app, cents }));
  const t = totals(lines);
  const apps = jobs.flatMap((j) => j.choices);
  const priced = prices.filter((p) => p.priced > 0);
  const listedApps = priced.reduce((sum, p) => sum + p.priced, 0);
  const free = priced.reduce((sum, p) => sum + p.free, 0);
  const paid = middle(all.jobs.flatMap((j) => j.apps.flatMap((a) => firstPaidOf(a.plans))));
  const half = jobs.filter((j) => j.share > 0.5);
  const next = jobs[half.length];
  const inText = (name: string) => `${name.charAt(0).toLowerCase()}${name.slice(1)}`;
  const freeJobs = jobs.slice(0, average).filter((j) => freeStep(cheapest(j)));
  const dear = [...prices]
    .filter((p) => p.middle !== null)
    .sort((a, b) => b.middle! - a.middle!)
    .slice(0, 2);
  const names = lines.filter((l) => l.cents !== null).map((l) => l.name);
  const top = apps.find((a) => firstPaid(a) && freeStep(a)?.limit);
  const out: (Question | null)[] = [
    paid === null
      ? null
      : {
          q: 'How much do Shopify apps cost a month?',
          a: `Of the ${formatCount(listedApps)} apps our stores use most and that list a price, ${formatCount(free)} have a free plan, and the middle first paid plan costs ${money(paid)} a month. ${listed(names)}, the most used apps for their jobs, start at ${dollars(t.monthly)} a month together and at ${dollars(t.grown)} once you are past the free plans.`,
        },
    half.length && next
      ? {
          q: 'Which apps does a Shopify store need?',
          a: `${half.length === 1 ? 'One job is' : `${capitalize(inWords(half.length))} jobs are`} covered by more than half of the ${n} stores we checked: ${listed(half.map((j) => `${inText(j.name)} (${percent(j.share)})`))}. ${next.name} comes next with ${percent(next.share)}. The rest depends on what you sell, so pick your line of business above.`,
        }
      : null,
    {
      q: 'How many apps does a Shopify store use?',
      a: `The ${n} stores we checked run ${all.apps_per_store.median} apps in the middle: half run more, half fewer. Those apps cover about ${average} different jobs on average.`,
      href: '/guides/shopify-app-stack-by-industry',
      linkLabel: 'See it for every industry',
    },
    freeJobs.length
      ? {
          q: 'Can you run a Shopify store on free apps only?',
          a: `To start with, yes: for ${freeJobs.length === average ? `each of the ${average}` : `${freeJobs.length} of the ${average}`} jobs stores cover most there is an app with a free plan. They have limits.${top ? ` ${top.name}, for example, is free for “${freeStep(top)!.limit!.toLowerCase()}”, then costs ${money(firstPaid(top)!.cents)} a month.` : ''}`,
        }
      : null,
    dear.length === 2
      ? {
          q: 'Which Shopify apps cost the most?',
          a: `By listed prices, ${inText(dear[0]!.name)}: the middle first paid plan is ${money(dear[0]!.middle!)} a month. ${dear[1]!.name} follows with ${money(dear[1]!.middle!)}. Makers of apps for large brands often list no price at all, and we say so where that is the case.`,
          href: dear[0]!.href,
          linkLabel: `Compare apps for ${inText(dear[0]!.name)}`,
        }
      : null,
    {
      q: 'Why can an app cost more than its listed price?',
      a: 'Many plans grow with your orders, contacts or visitors, and some add a fee per message or a share of each sale. The prices here are the listed plans, so check the limit of a plan against your own month. Shopify’s own subscription is not included.',
    },
  ];
  return out.filter((x) => x !== null);
}
const firstPaidOf = (plans: Insights['jobs'][number]['apps'][number]['plans']): number[] => {
  const s = plans?.find((p) => p.cents > 0);
  return s ? [s.cents] : [];
};
