/**
 * Every guide: slug, titles and how guides point at each other. The pages live in
 * src/pages/guides/<slug>.astro; the index, the sitemap and "Read next" read this list.
 * `title` is the visible H1, so it never contains "Shopify"; `seoTitle` may.
 */
export type GuideKind = 'evidence' | 'choosing' | 'examples';

export interface Guide {
  slug: string;
  title: string;
  seoTitle: string;
  description: string;
  /** One line for lists: what the reader gets. */
  summary: string;
  kind: GuideKind;
  published: string;
  /** Last time the text was edited. The page shows the later of this and the data date. */
  updated: string;
  related: readonly string[];
}

const list = [
  {
    slug: 'most-used-shopify-themes',
    title: 'The themes real stores use most',
    seoTitle: 'Most used Shopify themes, counted on real stores',
    description:
      'Which Shopify themes stores really run: the 15 most used in our own scan, free against paid, by industry, and what the ranking does not tell you.',
    summary: 'The 15 most used themes, free against paid, and by industry.',
    kind: 'evidence',
    published: '2026-12-26',
    updated: '2026-12-26',
    related: [
      'free-vs-paid-shopify-themes',
      'how-to-choose-a-shopify-theme',
      'shopify-app-stack-by-industry',
    ],
  },
  {
    slug: 'most-used-shopify-apps',
    title: 'The apps real stores run, job by job',
    seoTitle: 'Most used Shopify apps, by job, counted on real stores',
    description:
      'The most used Shopify apps for email, reviews, support, upsells, loyalty and more, from our own scan of real stores, and how many apps a typical store runs.',
    summary: 'What the typical store installs for email, reviews, support and the rest.',
    kind: 'evidence',
    published: '2026-12-26',
    updated: '2026-12-26',
    related: [
      'shopify-app-stack-by-industry',
      'free-vs-paid-shopify-themes',
      'shopify-product-page-examples',
    ],
  },
  {
    slug: 'shopify-app-stack-by-industry',
    title: 'How the app stack changes with what you sell',
    seoTitle: 'Shopify app stack by industry: fashion, beauty, food, pets and more',
    description:
      'Which jobs stores in 14 industries use Shopify apps for, side by side: subscriptions in food, returns in activewear, wishlists in jewelry, with the apps they picked.',
    summary: 'Fourteen industries side by side: where they agree and where they split.',
    kind: 'evidence',
    published: '2026-12-26',
    updated: '2026-12-26',
    related: [
      'most-used-shopify-apps',
      'most-used-shopify-themes',
      'how-to-choose-a-shopify-theme',
    ],
  },
  {
    slug: 'free-vs-paid-shopify-themes',
    title: 'Free or paid theme: what stores on both sides show',
    seoTitle: 'Free vs paid Shopify themes: who runs each and what paying gets you',
    description:
      'Well-known stores that run a free Shopify theme, what the paid ones cost, the features only paid themes list, and when paying makes sense.',
    summary: 'Well-known stores on free themes, and the features you only get by paying.',
    kind: 'choosing',
    published: '2026-12-26',
    updated: '2026-12-26',
    related: [
      'how-to-choose-a-shopify-theme',
      'most-used-shopify-themes',
      'how-to-tell-what-theme-a-store-uses',
    ],
  },
  {
    slug: 'how-to-choose-a-shopify-theme',
    title: 'How to choose a theme for your store',
    seoTitle: 'How to choose a Shopify theme, step by step',
    description:
      'A working order for choosing a Shopify theme: start from your products, look at stores that sell the same, check features against app costs, and test before you pay.',
    summary: 'A working order, from your products to a test you can run before paying.',
    kind: 'choosing',
    published: '2026-12-26',
    updated: '2026-12-26',
    related: [
      'free-vs-paid-shopify-themes',
      'most-used-shopify-themes',
      'shopify-product-page-examples',
    ],
  },
  {
    slug: 'how-to-tell-what-theme-a-store-uses',
    title: 'How to tell what theme a store uses',
    seoTitle: 'How to tell what Shopify theme a store is using',
    description:
      'Two ways to find the Shopify theme a store runs: paste the address into a detector, or type one line in your browser. Plus what "custom" and "headless" mean.',
    summary: 'One line in your browser, or our detector, and how to read the answer.',
    kind: 'choosing',
    published: '2026-12-26',
    updated: '2026-12-26',
    related: [
      'most-used-shopify-themes',
      'how-to-choose-a-shopify-theme',
      'shopify-homepage-examples',
    ],
  },
  {
    slug: 'shopify-product-page-examples',
    title: 'Product page examples, section by section',
    seoTitle: 'Shopify product page examples: what to put where',
    description:
      'Real Shopify product pages cut into sections: gallery, buy box, details, reviews and upsells, how often stores use each, and what to put in yours.',
    summary: 'What goes in the buy box, what goes under it, and how often stores do it.',
    kind: 'examples',
    published: '2026-12-26',
    updated: '2026-12-26',
    related: [
      'shopify-homepage-examples',
      'most-used-shopify-apps',
      'how-to-choose-a-shopify-theme',
    ],
  },
  {
    slug: 'shopify-homepage-examples',
    title: 'Home page examples: what stores put first, and what comes after',
    seoTitle: 'Shopify homepage examples: the sections stores use, in order',
    description:
      'Real Shopify home pages, section by section: what comes first under the header, how far down products start, and examples of each section you can learn from.',
    summary: 'The sections stores use, in order, and how far down products start.',
    kind: 'examples',
    published: '2026-12-26',
    updated: '2026-12-26',
    related: [
      'shopify-product-page-examples',
      'most-used-shopify-themes',
      'free-vs-paid-shopify-themes',
    ],
  },
] as const satisfies readonly Guide[];

export type GuideSlug = (typeof list)[number]['slug'];
export const GUIDES: readonly Guide[] = list;
export const guideHref = (slug: string) => `/guides/${slug}`;
export const guideBySlug = (slug: string): Guide => {
  const guide = GUIDES.find((g) => g.slug === slug);
  if (!guide) throw new Error(`Unknown guide ${slug}`);
  return guide;
};
