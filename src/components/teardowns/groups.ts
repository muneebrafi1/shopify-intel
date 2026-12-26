/** What each teardown is good for: the order they are read in. New ones go to "More stores". */
export const TEARDOWN_GROUPS = [
  {
    id: 'home-pages',
    title: 'What to put on a home page',
    text: 'Products first, categories first, or one picture and nothing else. Five stores, five answers.',
    slugs: ['youngla', 'thursdayboots', 'switch-nails', 'marinelayer', 'flybyjing'],
    guide: 'shopify-homepage-examples',
  },
  {
    id: 'free-themes',
    title: 'How far a free theme goes',
    text: 'Four stores that kept the free theme and spent the money elsewhere.',
    slugs: ['negativeunderwear', 'saltandstone', 'gravityblankets', 'thesill'],
    guide: 'free-vs-paid-shopify-themes',
  },
  {
    id: 'apps',
    title: 'What all those apps are for',
    text: 'Three stores with nine to thirteen apps, and which of them you can see on the page.',
    slugs: ['lskd', 'fishwife', 'fctrylab'],
    guide: 'most-used-shopify-apps',
  },
] as const;

const ORDER: readonly string[] = TEARDOWN_GROUPS.flatMap((g) => [...g.slugs]);
const place = (slug: string) => (ORDER.includes(slug) ? ORDER.indexOf(slug) : ORDER.length);

/** The one before and the one after, around the end too, so there is always a next. */
export function neighbors<T extends { slug: string }>(items: readonly T[], slug: string) {
  const list = [...items].sort((a, b) => place(a.slug) - place(b.slug));
  const i = list.findIndex((t) => t.slug === slug);
  if (i < 0 || list.length < 3) return { prev: null, next: null };
  return { prev: list.at(i - 1)!, next: list[(i + 1) % list.length]! };
}
