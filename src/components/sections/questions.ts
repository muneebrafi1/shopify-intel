/**
 * What our captures say about one section type, as the questions people ask before they build one.
 * Every number is a count over captured pages. A question we cannot answer is left out.
 */
import type { Question } from '~/lib/seo';
import type { Facet, SectionTypeDetail } from '~/server/api/v1/types';
import type { SectionGuide } from './guides';
import { fmt, listWords, ordinal, pageLabel } from './library';

const FEW = 4;
const share = (part: number, whole: number) => Math.round((part / Math.max(1, whole)) * 100);
/** "a hero section" → "the hero section" */
const the = (one: string) => one.replace(/^an? /, 'the ');

export function sectionQuestions({
  detail,
  words,
  apps,
  examples,
}: {
  detail: SectionTypeDetail;
  words: Pick<SectionGuide, 'one' | 'many'>;
  apps: readonly Facet[];
  /** Stores with an example: what the apps are counted out of. */
  examples: number;
}): Question[] {
  const { devices, pages, before, after } = detail;
  const { one, many } = words;
  const out: Question[] = [];
  const main = pages[0];
  const page = main ? pageLabel(main.page_type).toLowerCase() : '';

  if (main && main.captured >= 20 && main.with_section >= FEW) {
    const elsewhere = pages.slice(1, 4).filter((p) => p.with_section >= FEW);
    out.push({
      q: `Do most Shopify stores have ${one}?`,
      a: `${fmt(main.with_section)} of the ${fmt(main.captured)} ${page}s we captured have one, which is ${share(main.with_section, main.captured)}%.${
        elsewhere.length > 0
          ? ` We also saw it on ${listWords(
              elsewhere.map(
                (p) => `${fmt(p.with_section)} ${pageLabel(p.page_type).toLowerCase()}s`,
              ),
            )}.`
          : ''
      }`,
    });
  }
  if (main && main.with_section >= FEW) {
    const near = (list: SectionTypeDetail['before']) =>
      listWords(list.slice(0, 3).map((n) => n.type.name.toLowerCase()));
    out.push({
      q: `Where does ${the(one)} go on the page?`,
      a: `Usually ${ordinal(main.position)} from the top of the ${page}, counting the header.${
        before.length > 0 ? ` Right above it we saw ${near(before)} most often.` : ''
      }${after.length > 0 ? ` Right below it: ${near(after)}.` : ''}`,
    });
  }
  const range = (d: SectionTypeDetail['devices'][number]) =>
    `${fmt(d.height.p25)} and ${fmt(d.height.p75)}`;
  const desktop = devices.find((d) => d.device === 'desktop' && d.count >= FEW);
  const phone = devices.find((d) => d.device === 'mobile' && d.count >= FEW);
  if (desktop || phone)
    out.push({
      q: `How tall should ${one} be?`,
      a: `${
        desktop
          ? `Half of the ones we captured on desktop are between ${range(desktop)} pixels.${phone ? ` On a phone, between ${range(phone)}.` : ''}`
          : `Half of the ones we captured on a phone are between ${range(phone!)} pixels.`
      } A laptop shows about 900 pixels at once, a phone about 800.`,
    });
  const byApps = apps.reduce((n, a) => n + a.count, 0);
  if (examples >= FEW * 2) {
    const names = listWords(apps.slice(0, 3).map((a) => `${a.label} (${fmt(a.count)})`));
    out.push({
      q: `Do you need an app for ${one}?`,
      a:
        byApps === 0
          ? `No. None of our ${fmt(examples)} examples is drawn by an app we know: ${many} come with the theme.`
          : byApps * 2 > examples
            ? `Most stores use one. An app draws ${fmt(byApps)} of our ${fmt(examples)} examples, most often ${names}.`
            : `Usually not. An app draws ${fmt(byApps)} of our ${fmt(examples)} examples, most often ${names}. The rest come with the theme or were built for the store.`,
      ...(apps[0] && byApps > 0
        ? { href: `/apps/${apps[0].value}`, linkLabel: `${apps[0].label}: price and rating` }
        : {}),
    });
  }
  return out;
}
