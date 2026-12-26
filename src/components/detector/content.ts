/** Texts of the theme detector page: the steps, what a check can and cannot tell, the questions. */

export interface Step {
  title: string;
  /** Trusted, written here: only <kbd> and <code>. */
  html: string;
}

export const BY_HAND_STEPS: Step[] = [
  {
    title: 'Open the page source',
    html: 'Go to the store on a computer. In Chrome, Edge or Firefox on Windows press <kbd>Ctrl</kbd> <kbd>U</kbd>. In Chrome on a Mac press <kbd>Option</kbd> <kbd>Command</kbd> <kbd>U</kbd>. A tab full of code opens.',
  },
  {
    title: 'Search it for Shopify.theme',
    html: 'Press <kbd>Ctrl</kbd> <kbd>F</kbd>, or <kbd>Command</kbd> <kbd>F</kbd> on a Mac, and type <code>Shopify.theme</code>. No result means the store does not use a Shopify theme.',
  },
  {
    title: 'Read schema_name and schema_version',
    html: '<code>schema_name</code> is the theme’s own name and <code>schema_version</code> its version. The plain <code>name</code> next to them is only the label the store gave its copy, so do not go by that one.',
  },
  {
    title: 'Look up the theme_store_id',
    html: 'A number means the copy came from Shopify’s Theme Store: 887 is Dawn, 855 is Prestige. <code>null</code> means it did not: a custom theme, or one the team uploaded itself.',
  },
];

export interface Limit {
  title: string;
  text: string;
}

export const CAN_TELL: Limit[] = [
  {
    title: 'The theme behind a renamed copy',
    text: 'Stores often call their theme “Live” or “Black Friday”. We read the name its maker gave it, which stays the same.',
  },
  {
    title: 'The version, when the store prints it',
    text: 'You see how far behind the newest release a store is, for the themes we have a page on.',
  },
  {
    title: 'Apps that show up on the page',
    text: 'Reviews, popups, chat, wishlists and search load their own files. We match those to the app they belong to.',
  },
];

export const CANNOT_TELL: Limit[] = [
  {
    title: 'What a custom theme started from',
    text: 'When an agency builds a theme and names it after the store, nothing on the page says if Dawn was underneath. We call it custom and leave it there.',
  },
  {
    title: 'The theme of a headless store',
    text: 'Some teams use Shopify for products and checkout and write the pages themselves. There is no theme on such a store, so there is none to find.',
  },
  {
    title: 'Apps that work behind the scenes',
    text: 'Accounting, stock and email tools without a popup leave nothing on the home page. So a store can run more apps than we list.',
  },
];

export interface Question {
  q: string;
  a: string;
  link?: { href: string; label: string };
}

export const questions = (perHour: number): Question[] => [
  {
    q: 'How do I find out which theme a Shopify store uses?',
    a: 'Paste the store’s address in the box at the top of this page. We open its home page, read the theme name and version printed in the code, and tell you what the theme costs. You can also read it yourself in the page source with the four steps above.',
  },
  {
    q: 'Why does it say “custom theme”?',
    a: 'The store’s theme does not carry a name from the Theme Store. Usually an agency or the store’s own team built it, or changed a bought theme so much that they renamed it. You cannot buy a custom theme, but you can look for one with a similar layout.',
    link: { href: '/theme-finder', label: 'Find a theme for what you sell' },
  },
  {
    q: 'How does it know which apps a store uses?',
    a: 'Many apps add their own files to the page. We compare the addresses of those files, and the app blocks in the theme, with a list of apps we know. We only name an app when a file belongs to that one app and no other.',
  },
  {
    q: 'Is it free?',
    a: `Yes, and you do not need an account. You can start ${perHour} live checks an hour. Stores we already know do not count towards that.`,
  },
  {
    q: 'Does the store see that I checked it?',
    a: 'It sees one visit from our crawler, not from you. We send nothing about you to the store, and we do not add the stores you check to our site.',
  },
  {
    q: 'May I use the same theme as another store?',
    a: 'Yes, if it is in the Theme Store: a theme is sold to as many stores as want it. The photos, the texts and any custom code stay theirs, so bring your own.',
    link: { href: '/themes', label: 'See themes with prices' },
  },
  {
    q: 'I own a store. Can you leave it out?',
    a: 'Yes. Ask us to remove it and we will neither show it nor check it again. You can also block our crawler in robots.txt.',
    link: { href: '/opt-out', label: 'Remove my store' },
  },
];
