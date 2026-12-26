/**
 * Instant search over the FTS5 `search_index`: prefix matching on every word, grouped by kind,
 * best title matches first, then popularity. An empty query returns popular suggestions.
 *
 * Three kinds are not in the index. Industries and guides are short lists (lib/search-words.ts,
 * components/guides/registry.ts); a comparison is found when a query names two apps or two
 * themes. Groups come back in the order they answer the query.
 *
 * Statements per call: at most 12 (matches, one for a section named among other words, one retry
 * without filler words, one for typos, the lead stores, two for a pair, one industry count and up
 * to four for pictures).
 */
import type { Ctx } from '../api/v1/context.ts';
import { hrefs } from '../api/v1/hrefs.ts';
import type { Image } from '../api/v1/schemas/common.ts';
import type { SearchHit, SearchKind, SearchOutput } from '../api/v1/schemas/misc.ts';
import type { SqlValue } from '../db/types.ts';
import { screenshotImage, sectionCropImage } from '../media/urls.ts';
import { ftsPrefixQuery } from './fts.ts';
import { normalizeDomain } from '../lib/slug.ts';
import { jsonIds } from './refs.ts';
import { comparisonTitle } from './comparisons.ts';
import { PREVIEW_ORDER, PREVIEW_WHERE } from './visual.ts';
import { GUIDES, guideHref } from '~/components/guides/registry';
import { LEADS as INDUSTRY_LEADS } from '~/components/stores/inputs';
import { tidyStoreSubtitle } from '~/lib/format';
import {
  indexedWord,
  industryWord,
  isGeneric,
  matchIndustries,
  readPair,
  readSection,
  sameName,
  squash,
  topicWords,
  wordsOf,
  type IndustryMatch,
} from '~/lib/search-words';
import { SECTION_TYPES } from '~/lib/taxonomy';
import { appLogoSrc } from '~/lib/icons';
import { SEARCH_LEAD_DOMAINS, storeSearchRank } from '~/lib/stores-catalog.ts';

/** Every kind, in the order used when nothing in the query says otherwise. */
export const SEARCH_KINDS: ReadonlyArray<{ kind: SearchKind; label: string }> = [
  { kind: 'comparison', label: 'Comparisons' },
  { kind: 'theme', label: 'Themes' },
  { kind: 'app', label: 'Apps' },
  { kind: 'industry', label: 'Industries' },
  { kind: 'store', label: 'Stores' },
  { kind: 'section-type', label: 'Sections' },
  { kind: 'app-category', label: 'App categories' },
  { kind: 'guide', label: 'Guides' },
  { kind: 'vendor', label: 'Theme vendors' },
  { kind: 'teardown', label: 'Teardowns' },
];

const HREF: Record<SearchKind, (ref: string) => string> = {
  store: hrefs.store,
  theme: hrefs.theme,
  app: hrefs.app,
  'app-category': hrefs.appCategory,
  'section-type': hrefs.sectionType,
  teardown: hrefs.teardown,
  vendor: hrefs.themeVendor,
  industry: hrefs.storeCategory,
  comparison: hrefs.compare,
  guide: guideHref,
};

interface IndexRow {
  kind: SearchKind;
  ref: string;
  title: string;
  subtitle: string | null;
  /** Set when the page is not the usual one for its kind. */
  href?: string;
}

/** Icons for apps, page thumbnails for stores/themes/teardowns, a crop for section types. */
async function visuals(ctx: Ctx, rows: IndexRow[]) {
  const refs = (kind: SearchKind) => rows.filter((r) => r.kind === kind).map((r) => r.ref);
  const icons = new Map<string, string | null>();
  const thumbs = new Map<string, Image>();
  const key = (kind: string, ref: string) => `${kind}:${ref}`;
  type Shot = {
    ref: string;
    id: number;
    r2_key: string | null;
    width: number;
    height: number;
    is_placeholder: number;
  };
  const shotSql = (refCol: string, join: string) =>
    `SELECT ${refCol} AS ref, sh.id, sh.r2_key, sh.width, sh.height, sh.is_placeholder
     FROM screenshots sh JOIN stores st ON st.id = sh.store_id AND st.status = 'active' ${join}
     WHERE ${refCol} IN (SELECT value FROM json_each(?)) AND ${PREVIEW_WHERE}
     ORDER BY ${PREVIEW_ORDER}, st.list_position`;

  const tasks: Array<Promise<void>> = [];
  const apps = refs('app');
  if (apps.length) {
    tasks.push(
      ctx.db
        .all<{ slug: string; icon_url: string | null }>(
          'SELECT slug, icon_url FROM apps WHERE slug IN (SELECT value FROM json_each(?))',
          [jsonIds(apps)],
        )
        .then((r) =>
          r.forEach((a) => icons.set(key('app', a.slug), appLogoSrc(a.slug) ?? a.icon_url)),
        ),
    );
  }
  const addShots = (kind: SearchKind, sql: string, ids: string[]) => {
    if (!ids.length) return;
    tasks.push(
      ctx.db.all<Shot>(sql, [jsonIds(ids)]).then((r) =>
        r.forEach((s) => {
          if (!thumbs.has(key(kind, s.ref)))
            thumbs.set(key(kind, s.ref), screenshotImage(s, ctx.media));
        }),
      ),
    );
  };
  const leadsOf = (slug: string) => INDUSTRY_LEADS[slug] ?? [];
  addShots('store', shotSql('st.domain', ''), [
    ...refs('store'),
    ...refs('industry').flatMap(leadsOf),
  ]);
  addShots('theme', shotSql('t.slug', 'JOIN themes t ON t.id = sh.theme_id'), refs('theme'));
  addShots(
    'teardown',
    shotSql('td.slug', 'JOIN teardowns td ON td.store_id = st.id'),
    refs('teardown'),
  );
  const types = refs('section-type');
  if (types.length) {
    tasks.push(
      ctx.db
        .all<{
          section_type: string;
          id: number;
          r2_key_crop: string | null;
          height: number;
          w: number | null;
          is_placeholder: number;
          width: number;
        }>(
          `SELECT * FROM (
             SELECT s.section_type, s.id, s.r2_key_crop, s.height, s.w, s.is_placeholder, sh.width,
               ROW_NUMBER() OVER (PARTITION BY s.section_type ORDER BY s.is_placeholder, s.device, s.id) AS rn
             FROM sections s JOIN screenshots sh ON sh.id = s.screenshot_id
             JOIN stores st ON st.id = s.store_id AND st.status = 'active'
             WHERE s.is_current = 1 AND s.section_type IN (SELECT value FROM json_each(?))
           ) WHERE rn = 1`,
          [jsonIds(types)],
        )
        .then((r) =>
          r.forEach((s) =>
            thumbs.set(
              key('section-type', s.section_type),
              sectionCropImage(s, s.width, ctx.media),
            ),
          ),
        ),
    );
  }
  await Promise.all(tasks);
  // An industry is pictured by the same store as on /stores/category: a real capture first.
  for (const slug of refs('industry')) {
    const shots = leadsOf(slug).flatMap((domain) => thumbs.get(key('store', domain)) ?? []);
    const best = shots.find((s) => !s.is_placeholder) ?? shots[0];
    if (best) thumbs.set(key('industry', slug), best);
  }
  return (r: IndexRow): Pick<SearchHit, 'icon_url' | 'thumbnail'> => ({
    icon_url: icons.get(key(r.kind, r.ref)) ?? null,
    thumbnail: thumbs.get(key(r.kind, r.ref)) ?? null,
  });
}

function lev(a: string, b: string): number {
  const prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0]!;
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const up = prev[j]!;
      prev[j] = Math.min(up + 1, prev[j - 1]! + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = up;
    }
  }
  return prev[b.length]!;
}

/** Typo-tolerant fallback for a query that matched nothing: one or two letters off a title word. */
async function fuzzyRows(ctx: Ctx, q: string, kinds: SearchKind[], limit: number) {
  // "gymsharc store": the typo is in the name, not in "store".
  const said = topicWords(q);
  const term = (said.length > 0 ? said : wordsOf(q)).sort((a, b) => b.length - a.length)[0] ?? '';
  if (term.length < 4) return [];
  const pool = await ctx.db.all<IndexRow>(
    `SELECT kind, ref, title, subtitle FROM search_index
     WHERE kind IN (SELECT value FROM json_each(?)) AND search_index MATCH ?
     ORDER BY CAST(boost AS REAL) DESC LIMIT 600`,
    [JSON.stringify(kinds), `{title keywords} : "${term.slice(0, 3)}"*`],
  );
  const max = term.length <= 5 ? 1 : 2;
  const scored = pool
    .map((r) => {
      let d = 9;
      for (const w of wordsOf(r.title)) {
        d = Math.min(d, lev(term, w), lev(term, w.slice(0, term.length)));
      }
      return { r, d };
    })
    .filter((x) => x.d <= max)
    .sort((a, b) => a.d - b.d);
  const perKind = new Map<string, number>();
  return scored
    .filter(({ r }) => {
      const n = (perKind.get(r.kind) ?? 0) + 1;
      perKind.set(r.kind, n);
      return n <= limit;
    })
    .map((x) => x.r);
}

/** The store with exactly that name first, then the hand-picked leads, then as found. */
function sortStoreRows<T extends { kind: string; ref: string; title: string }>(
  rows: T[],
  q: string,
): T[] {
  const stores = rows.filter((r) => r.kind === 'store');
  if (stores.length < 2) return rows;
  const rank = (r: T) => (r.title.toLowerCase() === q ? -1 : storeSearchRank(r.ref));
  const order = new Map([...stores].sort((a, b) => rank(a) - rank(b)).map((r, i) => [r.ref, i]));
  return rows
    .map((r, i) => ({ r, i, k: r.kind === 'store' ? 1_000_000 + (order.get(r.ref) ?? i) : i }))
    .sort((a, b) => a.k - b.k)
    .map((x) => x.r);
}

function trimKinds<T extends { kind: string }>(rows: T[], limit: number): T[] {
  const n = new Map<string, number>();
  return rows.filter((r) => {
    const c = (n.get(r.kind) ?? 0) + 1;
    n.set(r.kind, c);
    return c <= limit;
  });
}

/** A pasted address ("https://www.gymshark.com/products/x") searches for the store it belongs to. */
export function searchableQuery(q: string): string {
  const looksLikeUrl = /^(https?:\/\/)?([a-z0-9-]+\.)+[a-z]{2,}([/?#].*)?$/i.test(q);
  return (looksLikeUrl && normalizeDomain(q)) || q;
}

/**
 * Subtitles written by an older index joined facts with a middle dot. Say the same thing in
 * words until that index is rebuilt (see SEARCH_INDEX in maintenance.ts).
 */
export function tidySubtitle(kind: SearchKind, subtitle: string | null): string | null {
  if (kind === 'store') return tidyStoreSubtitle(subtitle);
  if (!subtitle?.includes(' · ')) return subtitle;
  const [first = '', ...rest] = subtitle.split(' · ');
  const last = rest.join(', ');
  if (kind === 'app') return first === 'App' ? `${last} app` : `${last} app by ${first}`;
  if (kind === 'teardown') return `Teardown of ${last}`;
  if (kind === 'vendor') return last;
  return `${first}, ${last}`;
}

// ---------------------------------------------------------------------------------------------
// Two names in one query
// ---------------------------------------------------------------------------------------------
interface Named {
  kind: 'app' | 'theme';
  ref: string;
  title: string;
  subtitle: string | null;
  id: number;
  name: string;
}

/** 3 its whole name, 2 its first word, 1 the start of its name, 0 something else. */
function nameFit(side: string, row: Named): number {
  const typed = squash(side);
  if (typed === squash(row.name) || typed === squash(row.ref)) return 3;
  if (typed.length >= 4 && typed === wordsOf(row.name)[0]) return 2;
  return typed.length >= 3 && squash(row.name).startsWith(typed) ? 1 : 0;
}

/** The best reading of `side` among apps and among themes (rows come most used first). */
function resolveName(side: string, rows: readonly Named[]) {
  const best = (kind: Named['kind']) =>
    rows
      .filter((r) => r.kind === kind)
      .map((row) => ({ row, fit: nameFit(side, row) }))
      .filter((x) => x.fit > 0)
      .sort((a, b) => b.fit - a.fit)[0];
  return { app: best('app'), theme: best('theme') };
}

const asIndexRow = ({ kind, ref, title, subtitle }: Named): IndexRow => ({
  kind,
  ref,
  title,
  subtitle,
});
const pairRow = (a: Named, b: Named, hasPage: boolean): IndexRow => {
  const [x, y] = a.ref < b.ref ? [a, b] : [b, a];
  const ref = `${x.ref}-vs-${y.ref}`;
  return {
    kind: 'comparison',
    ref,
    title: comparisonTitle(a.name, b.name),
    subtitle: hasPage ? 'Which to pick, and how they differ' : `What we know about both ${a.kind}s`,
    ...(hasPage ? {} : { href: `/compare?a=${x.ref}&b=${y.ref}` }),
  };
};

/**
 * The comparison a query asks for ("judge.me vs loox", or just "klaviyo omnisend") with both
 * sides as results of their own. Without a page of its own the pair opens the picker with both
 * filled in. "klaviyo vs" lists what Klaviyo is compared with. Two statements.
 */
async function findPair(
  ctx: Ctx,
  q: string,
  limit: number,
): Promise<{ comparisons: IndexRow[]; sides: IndexRow[] }> {
  const none = { comparisons: [], sides: [] };
  const asked = readPair(q);
  if (!asked) return none;
  const typed = asked.open ? [asked.open] : asked.splits.flat();
  const all = [...new Set(typed.flatMap(wordsOf))].filter((w) => w.length > 1);
  const terms = all.some((w) => w.length > 2) ? all.filter((w) => w.length > 2) : all;
  if (terms.length === 0) return none;
  const rows = await ctx.db.all<Named>(
    `SELECT x.kind, x.ref, x.title, x.subtitle, COALESCE(a.id, t.id) AS id,
       COALESCE(a.short_name, t.name) AS name
     FROM (
       SELECT kind, ref, title, subtitle, CAST(boost AS REAL) AS boost FROM search_index
       WHERE kind IN ('app', 'theme') AND search_index MATCH ?
     ) x
     LEFT JOIN apps a ON x.kind = 'app' AND a.slug = x.ref
     LEFT JOIN themes t ON x.kind = 'theme' AND t.slug = x.ref
     ORDER BY x.boost DESC LIMIT 300`,
    [
      `{title keywords} : (${terms
        .slice(0, 6)
        .map((w) => `"${w}"*`)
        .join(' OR ')})`,
    ],
  );
  // One name that happens to have two words ("Candy Rack") is not a pair.
  if (!asked.asked && rows.some((r) => squash(r.name) === squash(q))) return none;

  const listFor = async (one: Named, start: string) => {
    const links = await ctx.db.all<{ slug: string; a: string; b: string }>(
      `SELECT c.slug, ${one.kind === 'app' ? 'x.short_name AS a, y.short_name AS b' : 'x.name AS a, y.name AS b'}
       FROM comparisons c
       JOIN ${one.kind}s x ON x.id = c.a_id AND x.status = 'active'
       JOIN ${one.kind}s y ON y.id = c.b_id AND y.status = 'active'
       WHERE c.kind = ? AND (c.a_id = ? OR c.b_id = ?) ORDER BY c.position LIMIT 40`,
      [one.kind, one.id, one.id],
    );
    const found = links.map((l) => ({ ...l, other: l.a === one.name ? l.b : l.a }));
    const fitting = found.filter((l) => start && squash(l.other).startsWith(squash(start)));
    return (fitting.length > 0 ? fitting : found).slice(0, limit).map((l): IndexRow => ({
      kind: 'comparison',
      ref: l.slug,
      title: comparisonTitle(one.name, l.other),
      subtitle: 'Which to pick, and how they differ',
    }));
  };
  const single = (side: string) => {
    const { app, theme } = resolveName(side, rows);
    return [app, theme].filter((x) => !!x).sort((a, b) => b.fit - a.fit)[0]?.row;
  };
  if (asked.open) {
    const one = single(asked.open);
    return one ? { comparisons: await listFor(one, ''), sides: [asIndexRow(one)] } : none;
  }

  const candidates = asked.splits
    .flatMap(([left, right]) => {
      const [l, r] = [resolveName(left, rows), resolveName(right, rows)];
      return (['app', 'theme'] as const).flatMap((kind) => {
        const [a, b] = [l[kind], r[kind]];
        if (!a || !b || a.row.ref === b.row.ref) return [];
        const fit = Math.min(a.fit, b.fit);
        // "reviews or loyalty" is about two jobs, unless both really are names.
        if ((isGeneric(left) && a.fit < 3) || (isGeneric(right) && b.fit < 3)) return [];
        // Nobody wrote "vs": one side has to be a whole name, the other at least a first word.
        if (!asked.asked && (a.fit + b.fit < 5 || isGeneric(left) || isGeneric(right))) return [];
        return [{ a: a.row, b: b.row, fit, sum: a.fit + b.fit }];
      });
    })
    .sort((x, y) => y.sum - x.sum)
    .slice(0, 6);
  if (candidates.length === 0) {
    // "klaviyo vs o": the first name is clear, the second is still being typed.
    const [left, right] = asked.asked ? asked.splits[0]! : ['', ''];
    const one = left ? single(left) : undefined;
    return one ? { comparisons: await listFor(one, right), sides: [asIndexRow(one)] } : none;
  }
  const slugOf = (c: { a: Named; b: Named }) => pairRow(c.a, c.b, true).ref;
  const pages = new Set(
    (
      await ctx.db.all<{ slug: string }>(
        'SELECT slug FROM comparisons WHERE slug IN (SELECT value FROM json_each(?))',
        [jsonIds([...new Set(candidates.map(slugOf))])],
      )
    ).map((r) => r.slug),
  );
  const pick =
    candidates.find((c) => pages.has(slugOf(c))) ??
    candidates.find((c) => asked.asked || c.fit === 3);
  if (!pick) return none;
  return {
    comparisons: [pairRow(pick.a, pick.b, pages.has(slugOf(pick)))],
    sides: [asIndexRow(pick.a), asIndexRow(pick.b)],
  };
}

// ---------------------------------------------------------------------------------------------
// Industries and guides
// ---------------------------------------------------------------------------------------------
async function industryRows(ctx: Ctx, found: readonly IndustryMatch[]): Promise<IndexRow[]> {
  if (found.length === 0) return [];
  const counts = await ctx.db.all<{ slug: string; n: number }>(
    `SELECT category_slug AS slug, COUNT(*) AS n FROM stores
     WHERE status = 'active' AND is_curated = 1
       AND category_slug IN (SELECT value FROM json_each(?)) GROUP BY category_slug`,
    [jsonIds(found.map((i) => i.slug))],
  );
  return found.flatMap((i): IndexRow[] => {
    const n = counts.find((c) => c.slug === i.slug)?.n ?? 0;
    if (n === 0) return [];
    return [
      {
        kind: 'industry',
        ref: i.slug,
        title: i.name,
        subtitle: `${n} ${n === 1 ? 'store' : 'stores'} and what they run`,
      },
    ];
  });
}

/** Words of a guide that its title does not have. */
const GUIDE_WORDS: Record<string, string> = {
  'most-used-shopify-themes': 'popular best top ranking statistics',
  'most-used-shopify-apps': 'popular best top must have essential statistics',
  'shopify-app-stack-by-industry': 'niche',
  'free-vs-paid-shopify-themes': 'premium worth versus cost price',
  'how-to-choose-a-shopify-theme': 'which best pick right',
  'how-to-tell-what-theme-a-store-uses': 'find detect detector identify know which is using',
  'shopify-product-page-examples': 'pdp design layout inspiration',
  'shopify-homepage-examples': 'landing design layout inspiration',
};
const LINKING = new Set(['a', 'an', 'the', 'is', 'my', 'for', 'of', 'to', 'i', 'in', 'does', 'do']);

/** Guides with every typed word in their title. `lead`: the query is a phrase, not one word. */
function guideRows(q: string): { rows: IndexRow[]; lead: boolean } {
  const typed = wordsOf(q).filter((w) => !LINKING.has(w));
  if (typed.length === 0 || q.length < 4) return { rows: [], lead: false };
  const phrase = wordsOf(q).join(' ');
  const says = (g: (typeof GUIDES)[number]) =>
    [g.title, g.seoTitle].some((t) => ` ${wordsOf(t).join(' ')}`.includes(` ${phrase}`));
  const rows = GUIDES.filter((g) => {
    const known = wordsOf(`${g.title} ${g.seoTitle} ${GUIDE_WORDS[g.slug] ?? ''}`);
    return typed.every((w) => known.some((k) => k.startsWith(w)));
  })
    .sort((a, b) => Number(says(b)) - Number(says(a)))
    .map((g): IndexRow => ({ kind: 'guide', ref: g.slug, title: g.title, subtitle: g.summary }));
  return { rows: rows.slice(0, 3), lead: typed.length > 1 };
}

export async function search(
  ctx: Ctx,
  input: { q: string; kinds?: SearchKind[] | undefined; limit: number },
): Promise<SearchOutput> {
  const q = input.q.trim();
  const kinds = input.kinds?.length ? input.kinds : SEARCH_KINDS.map((k) => k.kind);
  const query = searchableQuery(q);
  const fts = q ? ftsPrefixQuery(query, indexedWord) : null;
  const isSuggestion = !q;
  if (q && !fts) return { q, is_suggestion: false, groups: [] };

  const matching = (match: string | null) => {
    // Placeholders bind positionally: ORDER BY (inside the window) comes before WHERE.
    const params: SqlValue[] = [];
    let order = 'CAST(boost AS REAL) DESC, title';
    const where: string[] = ['kind IN (SELECT value FROM json_each(?))'];
    if (match) {
      // Exact title, then title prefix, then any match; popularity breaks ties.
      order = `CASE WHEN lower(title) = lower(?) THEN 0 WHEN lower(title) LIKE lower(?) || '%' THEN 1 ELSE 2 END,
        CAST(boost AS REAL) DESC, title`;
      params.push(q, q.replace(/[%_]/g, ''));
      where.push('search_index MATCH ?');
      params.push(JSON.stringify(kinds), match);
    } else {
      // Suggestions: popular themes, apps, curated stores and teardowns (unless kinds says otherwise).
      params.push(
        JSON.stringify(input.kinds?.length ? kinds : ['theme', 'app', 'store', 'teardown']),
      );
    }
    return ctx.db.all<IndexRow>(
      `SELECT kind, ref, title, subtitle FROM (
         SELECT kind, ref, title, subtitle, ROW_NUMBER() OVER (PARTITION BY kind ORDER BY ${order}) AS rn
         FROM search_index WHERE ${where.join(' AND ')}
       ) WHERE rn <= ?`,
      [...params, input.limit],
    );
  };
  const industries = q && kinds.includes('industry') ? matchIndustries(query) : [];
  const guides = q && kinds.includes('guide') ? guideRows(query) : { rows: [], lead: false };
  const [direct, pair, industry] = await Promise.all([
    matching(fts),
    q && query === q && kinds.includes('comparison')
      ? findPair(ctx, q, input.limit)
      : { comparisons: [], sides: [] },
    industryRows(ctx, industries),
  ]);
  const sides = pair.sides.filter((r) => kinds.includes(r.kind));
  const isSide = (r: IndexRow) => sides.some((s) => s.kind === r.kind && s.ref === r.ref);
  let rows = [...sides, ...direct.filter((r) => !isSide(r))];
  let used = fts;
  // "hero section examples", "buybox": the words around the name are in no title.
  const part = q && kinds.includes('section-type') ? readSection(query) : null;
  let sectionFirst = false;
  if (part && !rows.some((r) => r.kind === 'section-type')) {
    const named = SECTION_TYPES.filter((t) => sameName(t.name, part.rest));
    const found = named.length
      ? named.map((t): IndexRow => ({
          kind: 'section-type',
          ref: t.slug,
          title: t.name,
          subtitle: t.description,
        }))
      : part.asked
        ? (await matching(ftsPrefixQuery(part.rest, indexedWord))).filter(
            (r) => r.kind === 'section-type',
          )
        : [];
    rows = [...found, ...rows];
    sectionFirst = found.length > 0;
  }
  if (fts && rows.length === 0) {
    // "best clothing stores" is about clothing.
    const topic = topicWords(query).join(' ');
    const shorter =
      topic && topic !== wordsOf(query).join(' ') ? ftsPrefixQuery(topic, indexedWord) : null;
    if (shorter) {
      rows = await matching(shorter);
      used = shorter;
    }
  }
  if (rows.length === 0 && industry.length > 0) {
    // No name has "makeup" in it, but every Beauty store is worth a look.
    used = ftsPrefixQuery(industryWord(industry[0]!.ref));
    rows = (await matching(used)).filter((r) => r.kind === 'store');
  }
  if (fts && rows.length === 0 && industry.length === 0 && guides.rows.length === 0)
    rows = await fuzzyRows(ctx, query, kinds, input.limit);
  if (kinds.includes('store') && SEARCH_LEAD_DOMAINS.length) {
    const have = new Set(rows.filter((r) => r.kind === 'store').map((r) => r.ref));
    const leadParams: SqlValue[] = [jsonIds([...SEARCH_LEAD_DOMAINS])];
    let leadSql =
      "SELECT kind, ref, title, subtitle FROM search_index WHERE kind = 'store' AND ref IN (SELECT value FROM json_each(?))";
    if (used) {
      leadSql += ' AND search_index MATCH ?';
      leadParams.push(used);
    }
    const extra = await ctx.db.all<IndexRow>(leadSql, leadParams);
    rows = [...rows, ...extra.filter((r) => !have.has(r.ref))];
  }
  rows = [
    ...pair.comparisons,
    ...industry,
    ...guides.rows,
    ...trimKinds(sortStoreRows(rows, q.toLowerCase()), input.limit),
  ];
  const visual = await visuals(ctx, rows);

  /** What answers the query best comes first; the usual order breaks ties. */
  const needle = q.toLowerCase();
  const topic = topicWords(query).join(' ');
  const wantsApps = /\b(apps?|plugins?)\b/i.test(q) && topic !== '';
  const exactIndustry = industries.some((i) => i.exact);
  const place = (kind: SearchKind): number => {
    const usual = SEARCH_KINDS.findIndex((k) => k.kind === kind);
    if (!q || kind === 'comparison') return usual;
    if (exactIndustry && kind === 'industry') return 10;
    if (sectionFirst && kind === 'section-type') return 11;
    // "best reviews app": the job, then the apps that do it.
    if (wantsApps && kind === 'app') return 12;
    if (wantsApps && kind === 'app-category')
      return rows.some((r) => r.kind === kind && r.title.toLowerCase() === topic) ? 11 : 13;
    if (rows.some((r) => r.kind === kind && r.title.toLowerCase() === needle)) return 20 + usual;
    if (guides.lead && kind === 'guide') return 40;
    if (exactIndustry && kind === 'store') return 41;
    return 50 + usual;
  };
  const groups = SEARCH_KINDS.filter((k) => kinds.includes(k.kind))
    .flatMap((k) => {
      const items = rows
        .filter((r) => r.kind === k.kind)
        .map((r): SearchHit => ({
          kind: r.kind,
          ref: r.ref,
          title: r.title,
          subtitle:
            r.kind === 'section-type'
              ? (SECTION_TYPES.find((t) => t.slug === r.ref)?.description ?? r.subtitle)
              : tidySubtitle(r.kind, r.subtitle),
          href: r.href ?? HREF[r.kind](r.ref),
          ...visual(r),
        }));
      return items.length ? [{ kind: k.kind, label: k.label, items }] : [];
    })
    .sort((a, b) => place(a.kind) - place(b.kind));
  return { q, is_suggestion: isSuggestion, groups };
}
