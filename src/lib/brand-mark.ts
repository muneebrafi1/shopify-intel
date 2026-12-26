/**
 * The mark: two price tags crossed into a V, the back one ink, the front one yellow. The only place
 * its shape is written down. Used by the site logo, the icons and share cards (scripts/build-og.mjs,
 * scripts/og/build-share-images.mjs) and the downloads on /brand.
 */
export const MARK_VIEWBOX = '0 6 64 52.5';
export const BACK_TAG = 'M1.5 15 7 7.5h9.3l4.2 3.3L33 36.1 23.2 56.7 21.5 57Z';
export const FRONT_TAG = 'M62.5 15 57 7.5h-9.3l-4.2 3.3L22.5 57h20Z';
export const HOLES = { back: { cx: 12.1, cy: 15.7 }, front: { cx: 51.9, cy: 15.7 }, r: 3.1 };

export interface MarkInk {
  back: string;
  front: string;
  /** What shows through the punched holes. */
  backHole: string;
  frontHole: string;
}
export const MARK_YELLOW = '#ffdd00';
export const ON_LIGHT: MarkInk = {
  back: '#000',
  front: MARK_YELLOW,
  backHole: '#fff',
  frontHole: '#000',
};
export const ON_DARK: MarkInk = {
  back: '#fff',
  front: MARK_YELLOW,
  backHole: '#000',
  frontHole: '#000',
};
export const ON_YELLOW: MarkInk = {
  back: '#000',
  front: '#fff',
  backHole: MARK_YELLOW,
  frontHole: '#000',
};

/** One flat colour, for a large faint mark behind text. */
export const ONE_INK: MarkInk = {
  back: '#000',
  front: '#000',
  backHole: MARK_YELLOW,
  frontHole: MARK_YELLOW,
};

/** The shapes, without the <svg> around them. */
export const markShapes = (ink: MarkInk): string =>
  `<path d="${BACK_TAG}" fill="${ink.back}"/><path d="${FRONT_TAG}" fill="${ink.front}"/>` +
  `<circle cx="${HOLES.back.cx}" cy="${HOLES.back.cy}" r="${HOLES.r}" fill="${ink.backHole}"/>` +
  `<circle cx="${HOLES.front.cx}" cy="${HOLES.front.cy}" r="${HOLES.r}" fill="${ink.frontHole}"/>`;

export const markSvg = (ink: MarkInk): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${MARK_VIEWBOX}">${markShapes(ink)}</svg>`;

/** The mark on a black tile: favicon, app icon, profile picture. `pad` is the margin on a 64 grid. */
export const tileSvg = ({ radius = 14, pad = 10 } = {}): string => {
  const scale = (64 - 2 * pad) / 64;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="${radius}" fill="#000"/>` +
    `<g transform="translate(${pad} ${pad}) scale(${scale})">${markShapes(ON_DARK)}</g></svg>`
  );
};
