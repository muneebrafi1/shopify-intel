/**
 * What the detector says when it has no theme to show: what happened, and what to do instead.
 * Titles become the page's h1, so they never contain "Shopify" (trademark rule).
 */
import type { AddressProblem } from './address.ts';
import type { FetchFailure } from './fetch-store.ts';

export interface Problem {
  title: string;
  body: string;
  /** What the visitor can do now, in order of usefulness. */
  tips: string[];
  /** Trying the same address again can work. */
  retry: boolean;
  /** The visitor can still read the theme in their own browser: show the steps. */
  byHand: boolean;
}

const EXAMPLE = 'Type it the way it looks in the address bar, for example allbirds.com.';
const BY_HAND =
  'Open the store in your own browser and read the theme there. The four steps are below.';

export function addressMessage(problem: AddressProblem, hint: string | null = null): Problem {
  const say = (title: string, body: string, tips: string[] = [EXAMPLE]): Problem => ({
    title,
    body,
    tips,
    retry: false,
    byHand: false,
  });
  switch (problem) {
    case 'empty':
      return say(
        'Enter a store address first',
        'The box was empty, so there was nothing to check.',
      );
    case 'too-long':
      return say(
        'That address is too long',
        'We only need the first part of a link, up to the first slash.',
      );
    case 'no-ending':
      return say(
        'That looks like a name, not an address',
        'We need the full address with its ending, such as .com, .co.uk or .store.',
      );
    case 'scheme':
      return say(
        'We can only check web addresses',
        'The address has to start with https://, or with the store’s name.',
      );
    case 'credentials':
      return say(
        'Leave out the sign-in part',
        'That address contains a user name or password. Paste only the store’s own address.',
      );
    case 'email':
      return say(
        'That is an email address',
        hint
          ? `If you meant the store behind it, check ${hint}.`
          : 'We need the store’s web address.',
      );
    case 'port':
      return say(
        'Leave out the port number',
        'Public stores answer without the number after the colon. Paste the address without it.',
      );
    case 'ip':
    case 'private':
      return say(
        'That is not a public website',
        'We only open stores anyone can visit, by their name on the web.',
      );
    case 'own-site':
      return say('That is this website', 'Paste the address of a store and we will read that one.');
    case 'shopify-site':
      return say(
        'That page belongs to Shopify, not to a store',
        'We need the address shoppers use. Every store also has one that ends in myshopify.com.',
      );
    case 'other-platform':
      return say(
        'That is a profile, not a store',
        'Follow the shop link on that page, then paste the address it opens.',
      );
    case 'not-an-address':
      return say(
        'We could not read that as a web address',
        'It may have a space, a comma or a typing mistake in it.',
      );
  }
}

export function failureMessage(
  domain: string,
  reason: FetchFailure,
  status: number | null = null,
): Problem {
  const say = (title: string, body: string, tips: string[], retry: boolean): Problem => ({
    title,
    body,
    tips,
    retry,
    byHand: tips.includes(BY_HAND),
  });
  switch (reason) {
    case 'robots':
      return say(
        `${domain} asks tools like ours to stay out`,
        'Its robots.txt file does not allow us to open the home page, and we respect that.',
        [BY_HAND],
        false,
      );
    case 'robots-unavailable':
      return say(
        `${domain} did not tell us if we may look`,
        'Its server gave an error when we asked for robots.txt, the file that says what tools may open. Without it we do not open a store.',
        ['Try again in a few minutes.', BY_HAND],
        true,
      );
    case 'bot-check':
      return say(
        `${domain} turned our visit away`,
        'The store checks for automated visits and blocked ours. We do not try to get around that.',
        [BY_HAND],
        false,
      );
    case 'timeout':
      return say(
        `${domain} took too long to answer`,
        'We wait eight seconds for a store. This one had not finished by then.',
        ['Try again: a second visit is often faster.', BY_HAND],
        true,
      );
    case 'unreachable':
      return say(
        `We could not reach ${domain}`,
        'No website answered at that address. It may be misspelled, or the store may be offline.',
        [
          'Check the spelling and the ending, for example .com or .co.',
          'Open it in your browser to see if it loads.',
        ],
        true,
      );
    case 'http-error':
      return say(
        `${domain} answered with an error`,
        `Its home page returned error ${status ?? 'code'} instead of a store. It may be closed, paused or moved.`,
        ['Open it in your browser. If it sends you to another address, paste that one.'],
        true,
      );
    case 'not-html':
      return say(
        `${domain} did not send us a web page`,
        'The address opens a file or a data feed instead of a store’s home page.',
        ['Paste the address of the store itself, without the part after the first slash.'],
        false,
      );
    case 'too-many-redirects':
      return say(
        `${domain} kept sending us elsewhere`,
        'The address moved us on more than five times without showing a page. Some stores do this when a visitor has no cookies.',
        ['Open the store in your browser, then paste the address you end up on.', BY_HAND],
        false,
      );
    case 'blocked-redirect':
      return say(
        `${domain} sent us somewhere we do not go`,
        'It forwards to an address that is not an ordinary public website, so we stopped there.',
        ['Open the store in your browser, then paste the address you end up on.'],
        false,
      );
    case 'no-visit':
      return say(
        `We do not visit ${domain}`,
        'The owner asked us not to, so we have no live check for this store.',
        [BY_HAND],
        false,
      );
  }
}

export const optedOutMessage = (domain: string): Problem => ({
  title: `We do not show ${domain}`,
  body: 'The owner asked us not to show this store, so you will not find its theme or apps here.',
  tips: ['Check another store above, or browse the ones we do show.'],
  retry: false,
  byHand: false,
});

export const busyMessage = (retryAfterSeconds: number): Problem => {
  const minutes = Math.max(1, Math.ceil(retryAfterSeconds / 60));
  return {
    title: 'You have used this hour’s live checks',
    body: `Everyone gets 20 an hour, so that we never load stores too often. You can check again in ${minutes === 1 ? 'a minute' : `${minutes} minutes`}.`,
    tips: ['Stores we already know still open right away. They do not count.', BY_HAND],
    retry: false,
    byHand: true,
  };
};

/** The page is up and readable, but it is not a Shopify store. */
export const notShopifyMessage = (domain: string, platform: string | null): Problem => ({
  title: `There is no theme to find on ${domain}`,
  body: platform
    ? `This is not a Shopify store. Its home page loads files that belong to ${platform}, and nothing from Shopify.`
    : 'This is not a Shopify store as far as we can see: nothing on its home page comes from Shopify.',
  tips: [
    'If the shop lives at another address, such as shop.example.com, paste that one.',
    'Some brands sell through a separate site for each country. Try the one you shop on.',
  ],
  retry: false,
  byHand: false,
});
