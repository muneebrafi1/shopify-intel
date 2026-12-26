/**
 * Questions people type about a store or a kind of store, answered from what we found. A question
 * without a good answer is left out, and the wording follows the data, so two pages never read the
 * same (ui/Questions.astro shows them, lib/seo.ts faqPage() describes them).
 */
import type { Insights, StoreDetail } from '~/server/api/v1/types';
import type { Question } from '~/lib/seo';
import { formatDate, formatPrice, pluralize } from '~/lib/format';
import type { SetupCost } from './cost';
import { appForJob, jobWords, joinList, keyApps } from './words';
import type { ThemeKind } from './query';

interface StoreFacts {
  title: string;
  detail: StoreDetail;
  kind: ThemeKind;
  theme: string;
  /** Null when we have no price for it. */
  themeCents: number | null;
  /** The setup added up, when there are enough prices to do so. */
  cost: SetupCost | null;
  similar: readonly { store: { display_name: string }; same_theme: boolean }[];
  /** "beauty", or null without an industry. */
  word: string | null;
  hub: string | null;
}

const themePrice = (cents: number | null) =>
  cents === null ? '' : cents === 0 ? ', a free theme' : `, a ${formatPrice(cents)} theme`;

export function storeQuestions(f: StoreFacts): Question[] {
  const { title, detail, kind, theme } = f;
  const { store, apps } = detail;
  const day = formatDate(store.last_seen);
  const out: Question[] = [];
  const known = store.theme.theme;

  if (kind === 'known' && known)
    out.push({
      q: `What Shopify theme does ${title} use?`,
      a: `${title} uses ${known.name}${themePrice(f.themeCents)}${known.vendor ? ` made by ${known.vendor}` : ''}. We read the theme’s name${store.theme.version ? ` and version, ${store.theme.version},` : ''} in the code of ${store.domain} on ${day}.`,
      href: `${known.href}/stores`,
      linkLabel: `See other stores on ${known.name}`,
    });
  else if (kind === 'named')
    out.push({
      q: `What Shopify theme does ${title} use?`,
      a: `The code of ${store.domain} names a theme called ${theme}. That is what we read on ${day}; we have no price or maker for it yet.`,
    });
  else if (kind === 'custom')
    out.push({
      q: `What Shopify theme does ${title} use?`,
      a: `${title} runs a custom theme: the name in its code does not match a theme that is for sale. So you cannot buy the same one, but you can start from a theme with a similar layout.`,
      href: '/theme-finder',
      linkLabel: 'Find a theme for what you sell',
    });

  // One question about one app: the job people ask about first. The rest are in the next answer.
  for (const slug of ['email-and-sms', 'reviews', 'subscriptions', 'chat-and-support']) {
    const found = apps.groups.find((g) => g.category?.slug === slug)?.apps ?? [];
    if (found.length === 0) continue;
    const what = jobWords({ slug, name: '' }).app.replace(/^an? /, '');
    out.push({
      q: `Which ${what} does ${title} use?`,
      a:
        found.length === 1
          ? `${found[0]!.short_name}. We found its files on ${store.domain} on ${day}.`
          : `More than one: ${joinList(found.slice(0, 3).map((a) => a.short_name))}. We found their files on ${store.domain} on ${day}.`,
      href: found[0]!.href,
      linkLabel: `What ${found[0]!.short_name} does and costs`,
    });
    break;
  }

  const byJob = keyApps(apps.groups, 6).map((k) => appForJob(k.app.short_name, k.job.use));
  if (apps.total >= 3 && byJob.length >= 2) {
    const more = apps.total - byJob.length;
    out.push({
      q: `What Shopify apps does ${title} use?`,
      a: `At least ${apps.total}. Among them are ${joinList(byJob)}${more > 0 ? `, and ${more} more` : ''}. Apps that only work in the admin cannot be seen from outside, so there can be others.`,
    });
  }

  if (f.cost)
    out.push({
      q: `What would a store like ${title} cost to set up?`,
      a: `${f.cost.total}, counting the lowest listed prices of ${kind === 'known' ? `the ${theme} theme and its` : 'the'} apps${f.cost.partial ? ' we have a price for' : ''}. Plans grow with orders and contacts, so this is where you would start, not what ${title} pays.`,
    });

  const seen = [
    ...(known ? [`the ${known.name} theme`] : []),
    ...(apps.total > 0 ? [`${pluralize(apps.total, 'app')} made for Shopify stores`] : []),
  ];
  out.push({
    q: `Is ${title} a Shopify store?`,
    a: `Yes, ${store.domain} runs on Shopify. We opened it on ${day}${seen.length ? ` and found ${joinList(seen)}` : ''}.`,
    href: '/methodology',
    linkLabel: 'How we check a store',
  });

  const alike = f.similar.slice(0, 4).map((s) => s.store.display_name);
  if (alike.length >= 3 && f.word && f.hub && out.length < 6)
    out.push({
      q: `Which stores are similar to ${title}?`,
      a: `Among the ${f.word} stores we picked, ${joinList(alike)} come closest, by theme, by apps in common or by what they sell.`,
      href: f.hub,
      linkLabel: `All ${f.word} stores`,
    });
  return out.slice(0, 6);
}

/** Questions about one kind of store. `here`: "jewelry stores". */
export function industryQuestions(data: Insights, here: string, one: string): Question[] {
  const n = data.sample.stores;
  const out: Question[] = [];
  const pct = (x: number) => `${Math.round((x / n) * 100)}%`;
  const job = (slug: string) => data.jobs.find((j) => j.category.slug === slug);

  const themes = data.themes.items.filter((t) => t.stores >= 2).slice(0, 5);
  if (themes.length >= 2) {
    const first = themes.filter((t) => t.stores === themes[0]!.stores);
    const then = themes.slice(first.length);
    out.push({
      q: `What Shopify theme do ${here} use?`,
      a: `Among the ${n} ${here} we picked, ${joinList(first.map((t) => t.theme.name))} ${
        first.length > 1
          ? `lead with ${themes[0]!.stores} stores each`
          : `leads with ${themes[0]!.stores} stores`
      }${then.length ? `, then ${joinList(then.map((t) => `${t.theme.name} (${t.stores})`))}` : ''}. Many of the others run a theme made for them.`,
      href: `/theme-finder?sells=${data.industry?.slug ?? ''}`,
      linkLabel: 'See them with prices and examples',
    });
  }
  const { free, paid, identified } = data.themes;
  if (identified >= 8)
    out.push({
      q: `Do ${here} pay for their theme?`,
      a: `Of the ${identified} whose theme we have a price for, ${paid} use a paid theme and ${free} a free one.${
        paid > free
          ? ' So most of them paid once for a theme instead of starting with a free one.'
          : ' So a free theme is a normal place to start.'
      }`,
    });
  for (const [slug, what] of [
    ['email-and-sms', 'email app'],
    ['reviews', 'reviews app'],
    ['subscriptions', 'subscription app'],
  ] as const) {
    const j = job(slug);
    const [a, b] = j?.apps ?? [];
    if (!j || !a || a.stores < 5) continue;
    const far = !b || a.stores >= b.stores * 2.5;
    out.push({
      q: `Which ${what} do ${here} use?`,
      a: `${
        far
          ? `Mostly ${a.app.short_name}: ${a.stores} of ${n} run it (${pct(a.stores)})${b && b.stores >= 3 ? `, while ${b.app.short_name} comes second on ${b.stores}` : ''}.`
          : `${a.app.short_name} on ${a.stores} of ${n}, ahead of ${b.app.short_name} on ${b.stores}.`
      } ${j.stores === n ? 'All of them' : `${j.stores} of them`} have an app for this.`,
      href: a.app.href,
      linkLabel: `What ${a.app.short_name} does and costs`,
    });
  }
  const { median, overall_median } = data.apps_per_store;
  const common = data.jobs
    .filter((j) => j.share >= 0.35 && j.category.slug !== 'privacy-and-security')
    .slice(0, 3)
    .map(
      (j) => `${jobWords(j.category).title.toLowerCase().replace('sms', 'SMS')} (${pct(j.stores)})`,
    );
  if (median > 0)
    out.push({
      q: `How many apps does ${one} run?`,
      a: `Half of these ${here} run ${Math.round(median)} or fewer that we can detect${
        median === overall_median
          ? ', the same as across all the stores we picked'
          : `; across all the stores we picked it is ${Math.round(overall_median)}`
      }.${common.length > 1 ? ` They most often have one for ${joinList(common)}.` : ''}`,
    });
  return out.slice(0, 6);
}
