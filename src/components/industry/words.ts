/** How the industry pages name a line of business: the words people type, the same on every page. */
import { searchedWord } from '~/components/stores/industries';

interface Named {
  slug: string;
  name: string;
}
/** "jewelry stores", "clothing stores". */
export const tradeStores = (i: Named): string => `${searchedWord(i)} stores`;
/** "a jewelry store", "an electronics store". */
export function aTradeStore(i: Named): string {
  const word = searchedWord(i);
  return `${/^[aeiou]/.test(word) ? 'an' : 'a'} ${word} store`;
}

export const upper = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
/** "30%"; anything under one percent says so. */
export const pct = (share: number): string => {
  const p = share * 100;
  return p > 0 && p < 1 ? 'under 1%' : `${Math.round(p)}%`;
};
