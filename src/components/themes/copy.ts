/**
 * Sentences for the theme pages and the theme finder, all worked out from API data. The rule of
 * thumb used throughout: fewer than PATTERN stores in an industry is a sighting, not a pattern,
 * and the copy says so.
 */
import type { ThemeDetail, ThemeIndustry, ThemeListItem } from '~/server/api/v1/types';
import { industryStores } from '~/components/home/copy';
import { joinList } from '~/components/stores/words';
import { formatCount } from '~/lib/format';

export { industryStores, percent } from '~/components/home/copy';
export { jobWords, joinList } from '~/components/stores/words';

/** From this many stores on we call it a pattern. */
export const PATTERN = 3;

export const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** "1 store runs", "7 stores run". */
export const run = (n: number) => (n === 1 ? 'runs' : 'run');
export const storesWord = (n: number) => (n === 1 ? 'store' : 'stores');
export const singular = (stores: string) => stores.replace(/stores$/, 'store');

export const priceText = (t: Pick<ThemeListItem, 'price'>) =>
  t.price.is_free ? 'Free' : (t.price.label ?? 'Price not listed');

/** How a share compares with the usual one: "almost 3 times the usual rate". Null when it is close. */
export function timesUsual(share: number, overall: number): string | null {
  if (!overall || !share) return null;
  const r = share / overall;
  if (r < 0.67) return 'less often than usual';
  if (r < 1.4) return null;
  if (r < 1.75) return 'about one and a half times the usual rate';
  const k = Math.round(r);
  const times = k === 2 ? 'twice' : `${k} times`;
  const d = r - k;
  return `${Math.abs(d) <= 0.12 ? 'about' : d < 0 ? 'almost' : 'more than'} ${times} the usual rate`;
}

/**
 * "7 of 77 jewelry stores run it, almost 3 times the usual rate." Below PATTERN stores it is only
 * the count: the heading above such themes says that they are too few to call a pattern.
 */
export function industryReason(i: ThemeIndustry | InIndustry): string {
  const stores = industryStores(i);
  const base = `${i.stores} of ${i.of} ${stores} ${run(i.stores)} it`;
  if (i.stores < PATTERN) return `${base}.`;
  const times = timesUsual(i.share, i.overall_share);
  return times ? `${base}, ${times}.` : `${base}, about as often as other stores do.`;
}
interface InIndustry {
  slug: string;
  name: string;
  stores: number;
  of: number;
  share: number;
  overall_share: number;
}

/** Industries that pick the theme clearly more than others, the strongest first. */
export const leanings = (industries: readonly ThemeIndustry[]): ThemeIndustry[] =>
  industries
    .filter((i) => i.stores >= PATTERN && i.share >= 1.4 * i.overall_share)
    .sort((a, b) => b.share - a.share || b.stores - a.stores);

/** One line for a card or a table: who picks this theme. */
export function pickedBy(industries: readonly ThemeIndustry[]): string | null {
  const [top] = leanings(industries);
  if (top) return `${capitalize(industryStores(top))} pick it most: ${top.stores} of ${top.of}`;
  if (industries.length >= 6) return `Used across ${industries.length} kinds of store`;
  return null;
}

/** "Seen in footwear, toys & hobbies", for themes with too few stores for a lean. */
export function seenIn(industries: readonly ThemeIndustry[], max = 2): string | null {
  const names = industries.slice(0, max).map((i) => i.name.toLowerCase());
  return names.length ? `Seen in ${names.join(', ')}` : null;
}

/** Overall reason, when no industry is chosen. */
export function overallReason(t: ThemeListItem): string {
  const e = t.evidence;
  if (!e) return '';
  const base = `${formatCount(e.stores)} of ${formatCount(e.of)} stores ${run(e.stores)} it.`;
  const who = pickedBy(t.industries);
  return who ? `${base} ${who}.` : base;
}

const ORDINALS = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth'];
const ordinal = (n: number) => ORDINALS[n] ?? `${n}th`;

/** The answer paragraph of a theme page: how used, by whom, what it adds, what stores add to it. */
export function themeAnswer(detail: ThemeDetail, covered: number): string {
  const { theme, feature_gap: gap, apps_per_store: apps } = detail;
  const u = theme.usage;
  const out: string[] = [];
  const used = `We found ${theme.name} on ${formatCount(u.stores)} of the ${formatCount(u.denominator)} stores we checked`;
  out.push(
    u.rank === 1
      ? `${used}, more than any other theme we cover.`
      : u.rank && u.rank <= 8
        ? `${used}, ${ordinal(u.rank)} among the ${covered} themes we cover.`
        : `${used}.`,
  );
  const [first, second] = leanings(theme.industries);
  if (first) {
    const times = timesUsual(first.share, first.overall_share);
    out.push(
      `${capitalize(industryStores(first))} pick it most: ${first.stores} of the ${first.of} we looked at${times ? `, ${times}` : ''}.`,
    );
    if (second) out.push(`${capitalize(industryStores(second))} lean to it too.`);
  } else if (theme.industries.length >= 6) {
    out.push('No single line of business stands out among its stores.');
  } else if (theme.industries.length > 0) {
    out.push('That is too few to say which kind of store it suits, so judge it by the examples.');
  }
  if (gap && gap.only_here.length > 0 && !theme.price.is_free) {
    out.push(
      `Its maker lists ${gap.only_here.length} built-in features that ${gap.theme.name}, the most used free theme, does not have.`,
    );
  } else if (gap && gap.only_there.length > 0 && theme.price.is_free) {
    out.push(
      `Paid themes list more built in: ${gap.theme.name} (${gap.price.label}) has ${gap.only_there.length} features it does not.`,
    );
  }
  const names = detail.top_apps
    .filter((a) => a.stores >= PATTERN)
    .slice(0, 3)
    .map((a) => a.app.short_name);
  if (names.length > 1 && apps.median >= 1)
    out.push(
      `A typical store on it adds ${Math.round(apps.median)} apps, most often ${joinList(names)}.`,
    );
  return out.join(' ');
}
