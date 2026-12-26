/** A store's theme and apps as plain text, to paste into a brief, a message or an assistant. */
import type { AppListItem, StoreDetail } from '~/server/api/v1/types';
import { formatDate } from '~/lib/format';
import type { SetupCost } from './cost';
import { appPrice, detectedName, jobWords, joinList } from './words';

export function setupText(o: {
  title: string;
  detail: StoreDetail;
  /** "Prestige 9.3.0 by Maestrooo, $400", or what we say instead. */
  theme: string;
  facts: Map<string, AppListItem>;
  cost: SetupCost | null;
  url: string;
}): string {
  const { apps, pixels, store } = o.detail;
  const lines = apps.groups.flatMap((g) => {
    const names = g.apps.map((a) => {
      const fact = o.facts.get(a.slug);
      const price = fact ? appPrice(fact.pricing) : null;
      return price
        ? `${a.short_name} (${price.charAt(0).toLowerCase()}${price.slice(1)})`
        : a.short_name;
    });
    return names.length ? [`${jobWords(g.category).title}: ${names.join(', ')}`] : [];
  });
  const other = apps.unresolved.slugs.map(detectedName);
  return [
    `${o.title} (${store.domain}), checked ${formatDate(store.last_seen)}`,
    '',
    `Theme: ${o.theme}`,
    ...lines,
    ...(other.length ? [`Also detected: ${joinList(other)}`] : []),
    ...(pixels.length ? [`Tracking: ${joinList(pixels.map((p) => p.name))}`] : []),
    ...(o.cost ? ['', `To start with the same: ${o.cost.total} (lowest listed prices)`] : []),
    '',
    `Source: ${o.url}`,
  ].join('\n');
}
