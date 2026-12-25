/**
 * How stores build a page: which sections real captures contain, how far down they start, how
 * pages open under the header, and a few whole pages as outlines. Counted over the hand-picked
 * stores' current captures; planned (placeholder) layouts are never counted. Two statements, or
 * one without examples.
 */
import type { Ctx } from '../api/v1/context.ts';
import type { AnatomySection, PageAnatomy } from '../api/v1/schemas/evidence.ts';
import type { SectionCard } from '../api/v1/schemas/common.ts';
import type { Device, PageType, SectionType } from '../../lib/taxonomy.ts';
import { HIDDEN_SECTION_IDS } from '../../lib/section-leads.ts';
import { hasQualityFlags, SECTION_VISIBLE } from './quality.ts';
import { ratio, sectionTypeRef, storeRef } from './refs.ts';
import { groupedSectionCards } from './visual.ts';

/** On nearly every page whatever the store sells: left out of openings and section counts. */
const FRAME: ReadonlySet<string> = new Set(['announcement-bar', 'header', 'breadcrumbs', 'footer']);
const SCREEN: Record<Device, number> = { desktop: 900, mobile: 844 };
/** Below this many whole pages the first screens of every capture are counted instead. */
const MIN_WHOLE_PAGES = 30;
const OUTLINES = 6;
/** Pages this tall (CSS px) can be drawn side by side and still be read. */
const OUTLINE_PX = [2400, 9000] as const;

interface PageRow {
  height: number;
  captured_at: string | null;
  score: number;
  domain: string;
  name: string | null;
  is_curated: number;
  sections: string;
}
interface Placed {
  type: SectionType;
  y: number;
  height: number;
}

export function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const v = [...values].sort((a, b) => a - b);
  const mid = Math.floor(v.length / 2);
  return v.length % 2 ? v[mid]! : (v[mid - 1]! + v[mid]!) / 2;
}

const parseSections = (packed: string): Placed[] =>
  packed
    .split('|')
    .map((part) => {
      const [type, y, height] = part.split(':');
      return { type: type as SectionType, y: Number(y), height: Number(height) };
    })
    .sort((a, b) => a.y - b.y);

/** First three sections under the header; the same type back to back counts once. */
export function opening(types: readonly string[]): string[] {
  const body = types.filter((t) => !FRAME.has(t));
  return body.filter((t, i) => t !== body[i - 1]).slice(0, 3);
}

/** Up to `per` crops per type, spreading them over as many different stores as possible. */
function spread(
  pool: Map<string, SectionCard[]>,
  order: readonly string[],
  per: number,
  prefer: ReadonlySet<string>,
) {
  const used = new Map<string, number>();
  const out = new Map<string, SectionCard[]>();
  const rank = (c: SectionCard) =>
    prefer.has(c.store.domain) ? -1 : (used.get(c.store.domain) ?? 0);
  for (const type of order) {
    const cards = [...(pool.get(type) ?? [])];
    const picked: SectionCard[] = [];
    while (picked.length < per && cards.length) {
      cards.sort((a, b) => rank(a) - rank(b));
      const card = cards.shift()!;
      if (picked.some((p) => p.store.domain === card.store.domain)) continue;
      used.set(card.store.domain, (used.get(card.store.domain) ?? 0) + 1);
      picked.push(card);
    }
    out.set(type, picked);
  }
  return out;
}

export async function getPageAnatomy(
  ctx: Ctx,
  input: { page_type: PageType; device: Device; examples: number; prefer?: string[] | undefined },
): Promise<PageAnatomy> {
  const quality = await hasQualityFlags(ctx);
  const prefer = new Set(input.prefer ?? []);
  const [rows, crops] = await Promise.all([
    ctx.db.all<PageRow>(
      `SELECT sh.height, sh.captured_at, ${quality ? 'st.design_score' : '0'} AS score,
         st.domain, st.name, st.is_curated,
         GROUP_CONCAT(s.section_type || ':' || s.y || ':' || s.height, '|') AS sections
       FROM sections s
       JOIN screenshots sh ON sh.id = s.screenshot_id
       JOIN stores st ON st.id = s.store_id AND st.status = 'active' AND st.is_curated = 1
       WHERE s.page_type = ? AND s.device = ? AND s.is_current = 1 AND s.is_placeholder = 0
       GROUP BY s.screenshot_id
       ORDER BY score DESC, st.domain`,
      [input.page_type, input.device],
    ),
    input.examples > 0
      ? groupedSectionCards(ctx, {
          group: 's.section_type',
          where: [
            's.page_type = ? AND s.device = ? AND s.is_current = 1 AND s.is_placeholder = 0',
            'st.is_curated = 1',
            ...(quality ? [SECTION_VISIBLE] : []),
            ...(HIDDEN_SECTION_IDS.size
              ? [`s.id NOT IN (${[...HIDDEN_SECTION_IDS].join(',')})`]
              : []),
          ].join(' AND '),
          params: [input.page_type, input.device],
          // Best crops first; slivers and endless strips last, since neither reads as an example.
          order: `${prefer.size ? `CASE WHEN st.domain IN (${[...prefer].map((d) => `'${d}'`).join(', ')}) THEN 0 ELSE 1 END,` : ''}
            ${quality ? 'COALESCE(s.is_featured, 0) DESC,' : ''}
            CASE WHEN s.height BETWEEN 260 AND 1500 THEN 0 ELSE 1 END,
            ${quality ? 'COALESCE(s.design_score, 0) DESC, COALESCE(st.design_score, 0) DESC,' : ''} s.id`,
          per: input.examples * 4,
        })
      : null,
  ]);

  const captured = rows.map((r) => ({ ...r, placed: parseSections(r.sections) }));
  const whole = captured.filter((p) => p.placed.some((s) => s.type === 'footer'));
  const wholePage = whole.length >= MIN_WHOLE_PAGES;
  const pages = wholePage ? whole : captured;

  const byType = new Map<SectionType, { tops: number[]; positions: number[]; repeats: number }>();
  const openings = new Map<string, number>();
  for (const page of pages) {
    const seen = new Map<SectionType, number>();
    for (const s of page.placed) {
      const count = seen.get(s.type) ?? 0;
      seen.set(s.type, count + 1);
      let t = byType.get(s.type);
      if (!t) byType.set(s.type, (t = { tops: [], positions: [], repeats: 0 }));
      if (count === 0) {
        t.tops.push(s.y);
        t.positions.push(page.height > 0 ? s.y / page.height : 0);
      } else if (count === 1) t.repeats += 1;
    }
    const first = opening(page.placed.map((s) => s.type));
    if (first.length === 3) openings.set(first.join('|'), (openings.get(first.join('|')) ?? 0) + 1);
  }

  const ordered = [...byType]
    .map(([type, t]) => ({ type, ...t, position: median(t.positions) }))
    .sort((a, b) => a.position - b.position || b.tops.length - a.tops.length);
  const picked = crops
    ? spread(
        new Map([...crops].map(([type, g]) => [String(type), g.cards])),
        ordered.map((t) => t.type),
        input.examples,
        prefer,
      )
    : null;
  const sections: AnatomySection[] = ordered.map((t) => ({
    type: sectionTypeRef(t.type),
    pages: t.tops.length,
    share: ratio(t.tops.length, pages.length),
    repeated: ratio(t.repeats, t.tops.length),
    position: Math.round(t.position * 1000) / 1000,
    top_px: Math.round(median(t.tops)),
    examples: picked?.get(t.type) ?? [],
  }));

  const dates = pages.flatMap((p) => (p.captured_at ? [p.captured_at] : [])).sort();
  return {
    page_type: input.page_type,
    device: input.device,
    sample: {
      pages: pages.length,
      whole_page: wholePage,
      captured_from: dates[0] ?? null,
      captured_to: dates[dates.length - 1] ?? null,
    },
    median_sections: median(pages.map((p) => p.placed.filter((s) => !FRAME.has(s.type)).length)),
    median_height: Math.round(median(pages.map((p) => p.height))),
    viewport_height: SCREEN[input.device],
    sections,
    openings: [...openings]
      .filter(([, n]) => n > 1)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 6)
      .map(([types, n]) => ({
        types: types.split('|').map(sectionTypeRef),
        pages: n,
        share: ratio(n, pages.length),
      })),
    outlines: whole
      .filter((p) => p.height >= OUTLINE_PX[0] && p.height <= OUTLINE_PX[1])
      .slice(0, OUTLINES)
      .map((p) => ({
        store: storeRef(p),
        height: p.height,
        sections: p.placed.map((s) => ({
          type: sectionTypeRef(s.type),
          y: s.y,
          height: s.height,
        })),
      })),
  };
}
