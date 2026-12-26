/**
 * Layout for walls of section crops. Sections come in very different shapes (a hero is 2:1, a buy
 * box is tall, an announcement bar is a strip), so a wall never puts them in equal boxes: crops
 * are packed into rows, every crop in a row has the same height, and each row fills the width.
 * Nothing is letterboxed, and only very long crops are cut (at the bottom).
 */
import type { SectionCard } from '~/server/api/v1/types';

export type Crop = Pick<SectionCard, 'device' | 'crop'>;

/** Width of the content area the rows are planned for; they scale from there. */
const WALL = 1360;
const GAP = 24;
const LOOKAHEAD = 8;
/** Crops are never shown much larger than they were captured. */
const MAX_ZOOM = 1.06;

/** A crop at least this wide for its height is a strip (announcement bar, header, filters). */
const STRIP = 7;

/** Aspect ratio a crop is shown at: its own, unless it is so long that its end is cut off. */
export function shownRatio({ device, crop }: Crop): number {
  const own = crop.width / Math.max(1, crop.height);
  const floor = device === 'mobile' ? 0.5 : crop.width < 1000 ? 0.62 : 1.05;
  return Math.max(own, floor);
}

export const isStrip = (s: Crop) => s.crop.width / Math.max(1, s.crop.height) >= STRIP;

/** The row height a crop looks best at. */
function idealHeight(s: Crop): number {
  if (s.device === 'mobile') return isStrip(s) ? 64 : 430;
  if (s.crop.width < 1000) return 640;
  return 330;
}

export interface WallRow<T> {
  items: T[];
  /** Empty space at the end of an unfinished row, in the same unit as the ratios. */
  rest: number;
}

export function packRows<T extends Crop>(list: readonly T[], width = WALL): WallRow<T>[] {
  const left = [...list];
  const rows: WallRow<T>[] = [];
  const sum = (row: readonly T[]) => row.reduce((n, s) => n + shownRatio(s), 0);
  const heightOf = (row: readonly T[]) => (width - GAP * (row.length - 1)) / sum(row);
  const goalOf = (row: readonly T[]) =>
    Math.min(
      ...row.map((s) => Math.min(idealHeight(s), (s.crop.width * MAX_ZOOM) / shownRatio(s))),
    );
  const miss = (row: readonly T[]) => Math.abs(Math.log(heightOf(row) / goalOf(row)));

  while (left.length > 0) {
    const row = [left.shift()!];
    while (left.length > 0 && row.length < 8 && heightOf(row) > goalOf(row)) {
      let best = -1;
      let bestMiss = miss(row);
      left.slice(0, LOOKAHEAD).forEach((s, i) => {
        // A strip next to a picture would shrink the picture to the strip's height.
        if (isStrip(s) !== isStrip(row[0]!)) return;
        const m = miss([...row, s]);
        if (m < bestMiss - 0.02) [best, bestMiss] = [i, m];
      });
      if (best === -1) break;
      row.push(...left.splice(best, 1));
    }
    const goal = goalOf(row) * 1.12;
    const height = heightOf(row);
    // A row that would grow too tall to fill the width keeps its size and leaves space instead.
    const rest = height > goal && (left.length === 0 || height > goal * 1.6);
    rows.push({
      items: row,
      rest: rest ? Math.max(0, (width - GAP * row.length) / goal - sum(row)) : 0,
    });
  }
  return rows;
}

// ---------------------------------------------------------------------------------------------
// Collages: a few examples of one type on one card
// ---------------------------------------------------------------------------------------------
export type CollageShape = 'wide' | 'tall' | 'strips';

/** Strips are drawn at this scale on a card, so the words in them can still be read. */
export const STRIP_SCALE = 0.6;
const STRIP_GAP = 8;

export interface Collage<T> {
  shape: CollageShape;
  picks: T[];
  /** Usual width for one unit of height, to choose between side by side and stacked. */
  ratio: number;
}

/**
 * Picks the crops for a type's card and how to lay them out. Crops with an odd shape for their
 * type are passed over, and so are stores in `seen` (already on another card), while there are
 * enough others.
 */
export function collage<T extends SectionCard>(
  examples: readonly T[],
  {
    seen = new Set<string>(),
    height = 250,
    lead = false,
  }: { seen?: Set<string>; height?: number; lead?: boolean } = {},
): Collage<T> {
  const desktop = examples.filter((s) => s.device === 'desktop');
  const pool = desktop.length > 0 ? desktop : [...examples];
  const ratio = (s: Crop) => s.crop.width / Math.max(1, s.crop.height);
  const middle = pool.map(ratio).sort((a, b) => a - b)[Math.floor(pool.length / 2)] ?? 2;
  const narrow = pool.filter((s) => s.crop.width < 1000).length * 2 > pool.length;
  const shape: CollageShape = middle >= STRIP ? 'strips' : narrow ? 'tall' : 'wide';

  const odd = (s: T) => {
    const r = ratio(s);
    if (shape === 'strips') return r < STRIP * 0.8;
    if (shape === 'tall') return r > 1.1;
    return r > 4.2 || r < 1.1;
  };
  // One odd crop next to two good ones spoils the card: they are only used when there is no other.
  const good = pool.filter((s) => !odd(s));
  const score = (s: T) => (seen.has(s.store.domain) ? 1 : 0);
  const ordered = (good.length > 0 ? good : pool)
    .map((s, i) => ({ s, i }))
    .sort((a, b) => score(a.s) - score(b.s) || a.i - b.i)
    .map((x) => x.s);

  let picks: T[] = [];
  if (shape === 'strips') {
    // The card squeezes its bars a little to fit; skip any that would need more than that.
    let used = 0;
    for (const s of ordered) {
      if (used > height * 0.88) break;
      const h = s.crop.height * STRIP_SCALE + STRIP_GAP;
      if (picks.length > 0 && used + h > height * 1.12) continue;
      picks.push(s);
      used += h;
    }
  } else {
    // Two tall crops on a big card stay wide enough to read.
    picks = ordered.slice(0, lead && shape === 'tall' ? 2 : 3);
  }
  picks.forEach((s) => seen.add(s.store.domain));
  return { shape, picks, ratio: middle };
}
