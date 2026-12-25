/**
 * The pictures on a comparison: the same page of a store on each theme, or the same section
 * drawn by each app. Real captures come first; every picture keeps the store it came from.
 */
import type {
  AppDetail,
  ScreenshotThumb,
  SectionCard,
  StoreRef,
  ThemeDetail,
} from '~/server/api/v1/types';
import { CORE_PAGE_TYPES, PAGE_TYPES, type PageType } from '~/lib/taxonomy';
import { thumbUrl } from '~/lib/media';
import type { Side } from './verdict';

export interface Picture {
  src: string;
  width: number;
  height: number;
}
export interface Look {
  href: string;
  store: StoreRef;
  desktop: Picture | null;
  mobile: Picture | null;
  /** "Dawn 15.0": what the caption adds to the store name. */
  note: string | null;
  alt: string;
  isPlaceholder: boolean;
}
export type LookPair = Record<Side, Look | null>;

export const pageName = (slug: string) => PAGE_TYPES.find((p) => p.slug === slug)?.name ?? slug;

/** Longest slice a page picture ever shows, as a multiple of its width. */
const PAGE_SLICE = { desktop: 0.75, mobile: 1.9 } as const;
const PAGE_PX = { desktop: 960, mobile: 600 } as const;

function pagePicture(shot: ScreenshotThumb | null): Picture | null {
  if (!shot) return null;
  const { width, height, src } = shot.image;
  const cropHeight = Math.min(height, Math.round(width * PAGE_SLICE[shot.device]));
  return {
    src: thumbUrl(src, { cropHeight, width: PAGE_PX[shot.device] }),
    width,
    height: cropHeight,
  };
}

// ---------------------------------------------------------------------------------------------
// Themes
// ---------------------------------------------------------------------------------------------
type Shots = ThemeDetail['curated_stores'][number];
const pageOf = (s: Shots, page: PageType) => s.pages.find((p) => p.page_type === page);
const isReal = (s: Shots, page: PageType) => {
  const p = pageOf(s, page);
  return !!p && [p.desktop, p.mobile].some((x) => x && !x.is_placeholder);
};

function themeLook(t: ThemeDetail, s: Shots, page: PageType): Look | null {
  const shots = pageOf(s, page);
  if (!shots?.desktop && !shots?.mobile) return null;
  const real = (shots.desktop ?? shots.mobile)!;
  return {
    href: `${s.store.href}?page=${page}`,
    store: s.store,
    desktop: pagePicture(shots.desktop),
    mobile: pagePicture(shots.mobile),
    note: s.version ? `${t.theme.name} ${s.version}` : null,
    alt: `${pageName(page)} page of ${s.store.display_name}, a store on ${t.theme.name}`,
    isPlaceholder: real.is_placeholder,
  };
}

/** One look per core page type: the lead store where it can, another when its page is missing. */
export function themeStage(a: ThemeDetail, b: ThemeDetail): Array<{ page: PageType } & LookPair> {
  const pick = (t: ThemeDetail) => {
    const lead = t.curated_stores.find((s) => isReal(s, 'home')) ?? t.curated_stores[0];
    return (page: PageType) => {
      const s =
        (lead && isReal(lead, page) ? lead : undefined) ??
        t.curated_stores.find((x) => isReal(x, page)) ??
        lead;
      return s ? themeLook(t, s, page) : null;
    };
  };
  const [pa, pb] = [pick(a), pick(b)];
  return CORE_PAGE_TYPES.flatMap((page) => {
    const pair = { page, a: pa(page), b: pb(page) };
    return pair.a || pair.b ? [pair] : [];
  });
}

/** More home pages on a theme, without the stores the stage already shows. */
export function moreStores(t: ThemeDetail, shown: ReadonlySet<string>, limit = 3): Look[] {
  const rest = t.curated_stores.filter((s) => !shown.has(s.store.domain) && pageOf(s, 'home'));
  return [...rest.filter((s) => isReal(s, 'home')), ...rest.filter((s) => !isReal(s, 'home'))]
    .slice(0, limit)
    .flatMap((s) => themeLook(t, s, 'home') ?? []);
}

// ---------------------------------------------------------------------------------------------
// Apps
// ---------------------------------------------------------------------------------------------
export interface AppLooks {
  /** sections: what each app draws. stores: home pages of stores running it. */
  mode: 'sections' | 'stores' | 'empty';
  /** "Reviews on the product page"; null when the two sides show different things. */
  subject: { type: string; page: string } | null;
  rows: LookPair[];
}

interface Group {
  key: string;
  type: string;
  page: string;
  looks: Look[];
}
/** Section crops grouped by what and where they are, one look per store. */
function sectionGroups(d: AppDetail): Map<string, Group> {
  const byLook = new Map<string, SectionCard[]>();
  for (const s of d.seen_on.sections) {
    const key = `${s.type.slug}:${s.page_type}:${s.store.domain}`;
    byLook.set(key, [...(byLook.get(key) ?? []), s]);
  }
  const groups = new Map<string, Group>();
  for (const cards of byLook.values()) {
    const first = cards[0]!;
    const key = `${first.type.slug}:${first.page_type}`;
    const crop = (device: 'desktop' | 'mobile'): Picture | null => {
      const c = cards.find((x) => x.device === device)?.crop;
      return c ? { src: c.src, width: c.width, height: c.height } : null;
    };
    const group = groups.get(key) ?? {
      key,
      type: first.type.name,
      page: pageName(first.page_type).toLowerCase(),
      looks: [],
    };
    group.looks.push({
      href: first.href,
      store: first.store,
      desktop: crop('desktop'),
      mobile: crop('mobile'),
      note: first.theme ? `${first.theme.name} theme` : 'Custom theme',
      alt: `${first.type.name} by ${d.app.short_name} on the ${pageName(first.page_type).toLowerCase()} page of ${first.store.display_name}`,
      isPlaceholder: first.is_placeholder,
    });
    groups.set(key, group);
  }
  // Real captures first, then the ones that have both a desktop and a phone version.
  const cost = (l: Look) => (l.isPlaceholder ? 4 : 0) + (l.desktop ? 0 : 2) + (l.mobile ? 0 : 1);
  for (const g of groups.values()) g.looks.sort((p, q) => cost(p) - cost(q));
  return groups;
}

const biggest = (groups: Iterable<Group>): Group | null =>
  [...groups].sort((p, q) => q.looks.length - p.looks.length)[0] ?? null;

function pairUp(a: readonly Look[], b: readonly Look[], limit: number): LookPair[] {
  const n = Math.min(limit, Math.max(a.length, b.length));
  return Array.from({ length: n }, (_, i) => ({ a: a[i] ?? null, b: b[i] ?? null }));
}

export function appLooks(a: AppDetail, b: AppDetail, limit = 3): AppLooks {
  const [ga, gb] = [sectionGroups(a), sectionGroups(b)];
  const shared = biggest([...ga.values()].filter((g) => gb.has(g.key)));
  if (shared)
    return {
      mode: 'sections',
      subject: { type: shared.type, page: shared.page },
      rows: pairUp(shared.looks, gb.get(shared.key)!.looks, limit),
    };
  const [ma, mb] = [biggest(ga.values()), biggest(gb.values())];
  if (ma && mb) return { mode: 'sections', subject: null, rows: pairUp(ma.looks, mb.looks, limit) };

  const homes = (d: AppDetail): Look[] =>
    d.seen_on.stores
      .filter((s) => s.preview)
      .sort((p, q) => Number(p.preview!.is_placeholder) - Number(q.preview!.is_placeholder))
      .map((s) => ({
        href: s.store.href,
        store: s.store,
        desktop: pagePicture(s.preview),
        mobile: null,
        note: null,
        alt: `Home page of ${s.store.display_name}, a store running ${d.app.short_name}`,
        isPlaceholder: s.preview!.is_placeholder,
      }));
  const rows = pairUp(homes(a), homes(b), limit);
  return { mode: rows.length > 0 ? 'stores' : 'empty', subject: null, rows };
}

/** One shape for both pictures of a row, so neither side leaves a gap: the shorter one's. */
export function rowRatio(pair: LookPair, device: 'desktop' | 'mobile'): string {
  const [low, high] = device === 'desktop' ? [0.1, 0.72] : [0.3, 1.7];
  const ratios = [pair.a, pair.b].flatMap((l) => {
    const p = l?.[device] ?? l?.desktop ?? l?.mobile;
    return p ? [p.height / p.width] : [];
  });
  const r = Math.min(high, Math.max(low, Math.min(...ratios, high)));
  return `1 / ${r.toFixed(3)}`;
}
