/** What /apps/<app>/stores says: who uses an app, on which themes and next to what. Pure functions. */
import { joinList } from '~/components/stores/words';
import { timesUsual } from '~/components/themes/copy';
import { pluralize } from '~/lib/format';
import type { Question } from '~/lib/seo';
import type { AppDetail, AppUsage, StoreListItem } from '~/server/api/v1/types';
import { APP_STORES_PAGE } from './inputs';
import { pct, tradeStores } from './words';

/** Industries with enough stores to compare shares, the highest share first. */
const solid = (usage: AppUsage) => usage.industries.filter((i) => i.sample >= 15 && i.stores >= 3);

/** One or two sentences under the title: how many, and which kind of store uses it most. */
export function galleryLead(name: string, usage: AppUsage): string {
  const n = usage.stores;
  const first = `We found ${name} on ${n} of the ${usage.sample} stores we picked by hand (${pct(usage.share)}).`;
  const list = solid(usage);
  const [top] = list;
  const low = list[list.length - 1];
  if (n < 12)
    return `${first} That is too few to say which kind of store it suits, so look at each one.`;
  if (!top || !low || list.length < 3) return first;
  const ofTheir = (i: typeof top) => `${pct(i.share)} of ${tradeStores(i.industry)}`;
  if (usage.share >= 0.4)
    return `${first} It is common everywhere, from ${ofTheir(low)} to ${ofTheir(top)}.`;
  if (top.share < usage.share * 1.25)
    return `${first} No kind of store uses it much more than another.`;
  const times = timesUsual(top.share, usage.share);
  return `${first} It is most common among ${tradeStores(top.industry)}: ${top.stores} of ${top.sample} run it${times ? `, ${times}` : ''}.`;
}

export const themesTitle = (detail: AppDetail): string => {
  const [a, b] = detail.themes;
  if (!a) return 'The themes they run';
  return b && b.stores === a.stores
    ? `${a.theme.name} and ${b.theme.name} are the themes they run most`
    : `${a.theme.name} is the theme they run most`;
};
export const pairsTitle = (detail: AppDetail): string => {
  const [a] = detail.co_installed;
  if (!a) return 'The apps they run next to it';
  return a.share >= 0.5
    ? `${pct(a.share)} of them also run ${a.app.short_name}`
    : `${a.app.short_name} is the app they pair it with most`;
};

export function galleryQuestions(
  detail: AppDetail,
  usage: AppUsage,
  stores: readonly StoreListItem[],
): Question[] {
  const name = detail.app.short_name;
  const n = usage.stores;
  const out: Question[] = [
    {
      q: `How many Shopify stores use ${name}?`,
      a: `We found it on ${n} of the ${usage.sample} stores we picked by hand, ${pct(usage.share)}. That is a count of our own list, not of every Shopify store.`,
    },
  ];
  // One store from each of five lines of business, so the answer shows the range.
  const seen = new Set<string>();
  const brands = stores.filter((s) => {
    const key = s.category?.slug;
    return key && !seen.has(key) && seen.add(key);
  });
  if (brands.length >= 4)
    out.push({
      q: `Which brands use ${name}?`,
      a: `On our list: ${joinList(brands.slice(0, 5).map((s) => `${s.display_name} (${s.category!.name.toLowerCase()})`))}.${n > 5 ? ` The other ${n - Math.min(5, brands.length)} are on this page${n > APP_STORES_PAGE ? ' and the next ones' : ''}.` : ''}`,
    });
  const themes = detail.themes.filter((t) => t.stores >= 3).slice(0, 3);
  const part = themes.reduce((sum, t) => sum + t.stores, 0) / n;
  if (themes.length >= 2)
    out.push({
      q: `Which theme do stores with ${name} use?`,
      a: `Most often ${joinList(themes.map((t) => `${t.theme.name} (${pluralize(t.stores, 'store')})`))}.${part < 0.5 ? ` Together that is ${pct(part)} of them. The rest run other themes, so ${name} does not depend on the one you have.` : ''}`,
    });
  const next = detail.co_installed.filter((c) => c.stores >= 3).slice(0, 3);
  if (next.length >= 2)
    out.push({
      q: `Which apps do stores use with ${name}?`,
      a: `Stores that run ${name} also run ${joinList(next.map((c) => `${c.app.short_name} (${pct(c.share)})`))} most often.`,
    });
  return out;
}
