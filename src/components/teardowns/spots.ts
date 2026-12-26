/** Turns teardown notes into spots on the captures: page by page, top to bottom, numbered. */
import type { ScreenshotDetail, StoreDetail, TeardownNote } from '~/server/api/v1/types';
import type { Pin, Region } from '~/components/guides/CaptureFrame.astro';

export interface Spot {
  n: number;
  note: TeardownNote;
  shot: ScreenshotDetail;
  /** Null when the section is not on the capture we have now. */
  view: {
    region: Region;
    phone: Region;
    outline: Region;
    pin: Pin;
    /** Pin's distance from the top and from the right edge, as parts of the frame's width. */
    pinAt: number;
    pinIn: number;
  } | null;
  where: string;
}
export interface SpotPage {
  key: string;
  name: string;
  shot: ScreenshotDetail;
  screens: number;
  href: string;
  spots: Spot[];
}

/**
 * Phones show the left part of a full-width section, where the words usually start. These notes
 * (store, number in its file) are about something at the other end, so they show that part.
 */
const RIGHT_PART = new Set(['youngla.com 1', 'youngla.com 4']);

const VIEWPORT = { desktop: 900, mobile: 844 } as const;
const PAGE_ORDER = ['home', 'collection', 'product'];
const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

function viewOf(
  shot: ScreenshotDetail,
  note: TeardownNote,
  n: number,
  rightPart: boolean,
): Spot['view'] {
  const rect = note.section?.rect;
  if (!rect) return null;
  const { width: W, height: H } = shot;
  const mobile = shot.device === 'mobile';
  const margin = mobile ? 40 : 70;
  const window = (min: number, max: number, w: number) => {
    const h = Math.min(H, clamp(rect.h + 2 * margin, w * min, w * max));
    // Long sections show their top; short ones sit in the middle with the page around them.
    const top = rect.h + 2 * margin > h ? rect.y - margin : rect.y - (h - rect.h) / 2;
    return { y: Math.round(clamp(top, 0, H - h)), h: Math.round(h) };
  };
  const wide = window(mobile ? 1.2 : 0.42, mobile ? 1.8 : 0.72, W);
  const region: Region = { x: 0, w: W, ...wide };

  // Phones get a closer look at desktop pages: the part around the section.
  const narrow = rect.w < W * 0.6;
  const phoneW = mobile ? W : narrow ? Math.max(rect.w + 60, 560) : 1040;
  const phoneX = mobile
    ? 0
    : !narrow
      ? rightPart
        ? W - phoneW
        : 0
      : clamp(rect.x + rect.w / 2 - phoneW / 2, 0, W - phoneW);
  const phone: Region = mobile
    ? region
    : {
        x: Math.round(phoneX),
        w: Math.round(phoneW),
        ...window(0.6, narrow ? 1.35 : 0.95, phoneW),
      };

  const inset = mobile ? 20 : 34;
  const y = Math.max(rect.y, region.y) + Math.min(inset, rect.h / 2);
  const x = Math.min(rect.x + rect.w, W) - inset;
  return {
    region,
    phone,
    outline: rect,
    pin: {
      n,
      x,
      // At the other end when the right part is what the note is about, so it does not cover it.
      phoneX: rightPart
        ? Math.round(phone.x + phone.w * 0.06)
        : Math.min(x, Math.round(phone.x + phone.w * 0.94)),
      y,
    },
    pinAt: (y - region.y) / region.w,
    pinIn: (region.w - x) / region.w,
  };
}

function whereOf(shot: ScreenshotDetail, note: TeardownNote): string {
  const rect = note.section?.rect;
  if (!rect) return 'We have no picture of this part';
  const screens = rect.y / VIEWPORT[shot.device];
  if (screens < 0.75) return 'First screen';
  // Only a page captured down to its footer has an end we can point at.
  const whole = shot.sections.some((s) => s.type.slug === 'footer');
  if (whole && rect.y + rect.h >= shot.height - 40) return 'The very end of the page';
  const n = Math.max(1, Math.round(screens));
  return n === 1 ? 'One screen down' : `${n} screens down`;
}

export function spotPages(notes: TeardownNote[], store: StoreDetail): SpotPage[] {
  const shots = new Map<number, ScreenshotDetail>();
  for (const p of store.pages)
    for (const s of [p.screenshots.desktop, p.screenshots.mobile]) if (s) shots.set(s.id, s);

  const groups = new Map<string, { shot: ScreenshotDetail; notes: TeardownNote[] }>();
  for (const note of notes) {
    const shot = note.screenshot_id ? shots.get(note.screenshot_id) : undefined;
    if (!shot) continue;
    const key = `${shot.page_type.slug}-${shot.device}`;
    const group = groups.get(key) ?? { shot, notes: [] };
    group.notes.push(note);
    groups.set(key, group);
  }

  const order = (s: ScreenshotDetail) =>
    PAGE_ORDER.indexOf(s.page_type.slug) * 2 + (s.device === 'mobile' ? 1 : 0);
  let n = 0;
  return [...groups]
    .sort((a, b) => order(a[1].shot) - order(b[1].shot))
    .map(([key, { shot, notes: own }]) => {
      const page = shot.page_type.slug;
      const query = new URLSearchParams();
      if (page !== 'home') query.set('page', page);
      if (shot.device === 'mobile') query.set('device', 'mobile');
      const qs = query.toString();
      return {
        key,
        name: `The ${shot.page_type.name.toLowerCase()} page${shot.device === 'mobile' ? ', on a phone' : ''}`,
        shot,
        screens: Math.round((shot.height / VIEWPORT[shot.device]) * 2) / 2,
        href: `${store.store.href}${qs ? `?${qs}` : ''}`,
        spots: own
          .sort(
            (a, b) =>
              (a.section?.rect.y ?? Infinity) - (b.section?.rect.y ?? Infinity) || a.n - b.n,
          )
          .map((note) => {
            n += 1;
            const right = RIGHT_PART.has(`${store.store.domain} ${note.n}`);
            return {
              n,
              note,
              shot,
              view: viewOf(shot, note, n, right),
              where: whereOf(shot, note),
            };
          }),
      };
    });
}
