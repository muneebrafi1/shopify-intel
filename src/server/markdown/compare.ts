/** /compare/<a>-vs-<b>.md: when to pick which, then every fact side by side. */
import { sentenceCase } from '~/components/apps/jobs';
import { allFacts, featureGap } from '~/components/compare/differences';
import { verdict, type Reason } from '~/components/compare/verdict';
import { pluralize } from '~/lib/format';
import {
  APP_STORE_NOTE,
  THEME_STORE_NOTE,
  TRACE_NOTE,
  countedOn,
  orNull,
  readOn,
  renderDoc,
  sampleNote,
  type Built,
  type Ctx,
} from './doc';
import { joinMd, linker, list, mark, section, table } from './md';

const reasons = (items: readonly Reason[]) =>
  list(items.map((r) => mark`**${sentenceCase(r.want)}**: ${r.fact}`));

export async function compareDoc({ api, origin }: Ctx, pair: string): Promise<Built> {
  if (!/^[a-z0-9][a-z0-9.-]*-vs-[a-z0-9][a-z0-9.-]*$/.test(pair)) return null;
  const res = await orNull(api.getComparison({ pair }));
  if (!res) return null;
  const cmp = res.data;
  if (!cmp.is_canonical) return { redirect: `${cmp.href}.md` };

  const link = linker(origin);
  const { apps, themes } = cmp;
  const side = (s: 'a' | 'b') => {
    const item = apps ? apps[s].app : themes![s].theme;
    return {
      name: apps ? apps[s].app.short_name : item.name,
      href: item.href,
      usage: item.usage,
      read: apps ? apps[s].app.checked_on : (themes![s].theme_store?.checked_at ?? null),
    };
  };
  const [a, b] = [side('a'), side('b')];
  const v = verdict(cmp);
  const gap = featureGap(cmp);
  const industries = cmp.industries.filter((i) => i.a + i.b > 0);
  const shared = cmp.shared_stores;

  return renderDoc({
    origin,
    path: cmp.href,
    title: `${a.name} vs ${b.name}`,
    answer: mark`${v.answer} We found ${link(a.name, a.href)} on ${a.usage.stores} and ${link(b.name, b.href)} on ${b.usage.stores} of the ${a.usage.denominator} stores we checked.`,
    dates: [
      countedOn(a.usage.as_of),
      readOn(apps ? 'App Store listings' : 'Theme Store pages', a.read ?? b.read),
    ],
    json: `/api/v1/compare/${cmp.canonical_slug}`,
    body: [
      section(`Pick ${a.name} if you want`, reasons(v.a)),
      section(`Pick ${b.name} if you want`, reasons(v.b)),
      section(
        'Good to know',
        list([v.same.length ? `Both ${v.same.join(', and both ')}.` : null, ...v.watch]),
      ),
      section(
        'Side by side',
        table(
          ['Fact', a.name, b.name],
          allFacts(cmp)
            .filter((r) => r.label !== 'Sections in our library')
            .map((r) => [r.label, r.a, r.b]),
        ),
      ),
      gap
        ? section(
            'Features only one of them lists',
            list([
              gap.a.length ? mark`**${a.name}**: ${gap.a.join(', ')}` : null,
              gap.b.length ? mark`**${b.name}**: ${gap.b.join(', ')}` : null,
            ]),
          )
        : null,
      section(
        'Stores on each, by industry',
        table(
          ['Industry', 'Stores we picked', a.name, b.name],
          industries.map((i) => [link(i.industry.name, i.industry.href), i.stores, i.a, i.b]),
        ),
        apps && shared.total > 0
          ? mark`${pluralize(shared.total, 'store')} run${shared.total === 1 ? 's' : ''} both${shared.items.length ? mark`, such as ${joinMd(shared.items.slice(0, 6).map((s) => link(s.display_name, s.href)))}` : ''}.`
          : null,
      ),
      section(
        'More comparisons',
        list([
          ...cmp.related.slice(0, 8).map((r) => link(r.title, r.href)),
          link(
            `${a.name} alternatives`,
            `/alternatives/${apps ? apps.a.app.slug : themes!.a.theme.slug}`,
          ),
          link(
            `${b.name} alternatives`,
            `/alternatives/${apps ? apps.b.app.slug : themes!.b.theme.slug}`,
          ),
        ]),
      ),
    ],
    counted: [
      sampleNote(a.usage.denominator),
      apps ? TRACE_NOTE : null,
      apps ? APP_STORE_NOTE : THEME_STORE_NOTE,
      `Pages exist for the ${apps ? 'apps' : 'themes'} people weigh most often, not for every pair. The advice follows rules from the facts on this page; nobody paid for a place in it.`,
    ],
  });
}
