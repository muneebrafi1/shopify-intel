/**
 * Social cards (1200×630), drawn by scripts/og/build-share-images.mjs. Two kinds:
 *
 *  - Cards without a photo (home, index pages, tools, guides, industries, section types) are files
 *    in public/og/, kept in git and deployed with the site.
 *  - Store, theme, app and comparison cards are many and show captures, so they live in the media
 *    bucket. The owner uploads them.
 *
 * data/curation/share-cards.json lists the cards that really exist: the script writes it when the
 * files are written, or once an upload has succeeded. A page whose card is not in the list gets
 * undefined and falls back to /og-default.png, so og:image never points at a missing file.
 */
import cards from '../../data/curation/share-cards.json' with { type: 'json' };

/** public/og/<kind>/<key>.png */
export const PAGE_CARDS = ['page', 'guide', 'teardown', 'industry', 'section'] as const;
/** <bucket prefix>/<kind>/<key>.jpg under /media */
export const BUCKET_CARDS = ['store', 'theme', 'app', 'compare'] as const;
export type ShareOgKind = (typeof PAGE_CARDS)[number] | (typeof BUCKET_CARDS)[number];

const onPages = new Map<string, ReadonlySet<string>>(
  Object.entries(cards.public).map(([kind, keys]) => [kind, new Set<string>(keys)]),
);
const inBucket = new Map<string, ReadonlySet<string>>(
  Object.entries(cards.bucket.keys).map(([kind, keys]) => [kind, new Set<string>(keys)]),
);

export function shareOgSrc(kind: ShareOgKind, key: string): string | undefined {
  if (onPages.get(kind)?.has(key)) return `/og/${kind}/${key}.png`;
  if (inBucket.get(kind)?.has(key)) return `/media/${cards.bucket.prefix}/${kind}/${key}.jpg`;
  return undefined;
}
