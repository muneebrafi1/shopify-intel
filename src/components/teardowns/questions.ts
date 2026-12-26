/**
 * Questions about how one store's pages are laid out, answered from the captures on the teardown.
 * What it runs is answered on the store's own page.
 */
import type { SetupCost } from '~/components/stores/cost';
import { listWords, ordinal } from '~/components/sections/library';
import type { Question } from '~/lib/seo';
import type { ScreenshotDetail, StoreDetail } from '~/server/api/v1/types';

const SCREEN = 900;
/** Its products sit inside a block filed as something else, so the first row is not the first. */
const PRODUCTS_ELSEWHERE = new Set(['flybyjing.com']);
const lower = (s: string) => (/^[A-Z]{2}/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1));

export function teardownQuestions({
  detail,
  name,
  cost,
}: {
  detail: StoreDetail;
  name: string;
  cost: SetupCost | null;
}): Question[] {
  const shot = (page: string): ScreenshotDetail | null => {
    const s = detail.pages.find((p) => p.page_type.slug === page)?.screenshots.desktop;
    return s && !s.is_placeholder ? s : null;
  };
  const out: Question[] = [];
  const home = shot('home');
  const parts = home ? [...home.sections].sort((a, b) => a.order_index - b.order_index) : [];
  if (home && parts.length >= 4) {
    // Two of a kind in a row read as one, with their number.
    const runs: { name: string; n: number }[] = [];
    for (const part of parts) {
      const last = runs.at(-1);
      if (last?.name === lower(part.type.name)) last.n += 1;
      else runs.push({ name: lower(part.type.name), n: 1 });
    }
    const names = runs.map((r) => (r.n > 1 ? `${r.name} (${r.n} in a row)` : r.name));
    out.push({
      q: `What sections are on ${name}’s home page?`,
      a: `From top to bottom: ${listWords(names)}. That is ${parts.length} sections on ${screens(home.height)}.`,
      href: `${detail.store.href}`,
      linkLabel: 'See the whole page',
    });
    const first = parts.find((s) =>
      ['featured-collection', 'product-grid', 'upsell'].includes(s.type.slug),
    );
    if (first && !PRODUCTS_ELSEWHERE.has(detail.store.domain))
      out.push({
        q: `How far down does ${name} show its first products?`,
        a: `${first.rect.y < SCREEN * 0.75 ? 'On the first screen' : `About ${screens(first.rect.y)} down`} on a computer, as the ${ordinal(parts.indexOf(first) + 1)} section of the page.`,
        href: '/guides/shopify-homepage-examples',
        linkLabel: 'Where other stores start',
      });
  }
  if (cost)
    out.push({
      q: `What does it cost to start with a setup like ${name}’s?`,
      a: `${cost.total}. These are the lowest listed prices${cost.partial ? ', and some parts list none' : ''}. Plans grow with orders and contacts, and we do not know what ${name} pays.`,
      href: '/stack-planner',
      linkLabel: 'Plan your own setup',
    });
  return out;
}

function screens(px: number): string {
  const n = Math.max(1, Math.round((px / SCREEN) * 2) / 2);
  return n === 1 ? 'one screen' : `${n} screens`;
}
