/** /alternatives/<slug>.md: what else does the job, and what each one is better at. */
import { jobFor, sentenceCase } from '~/components/apps/jobs';
import { lookingFor, options } from '~/components/compare/alternatives';
import { joinAnd } from '~/components/compare/words';
import { pluralize } from '~/lib/format';
import { PRICE_UNKNOWN, RATING_UNKNOWN } from '~/lib/listing';
import {
  APP_STORE_NOTE,
  THEME_STORE_NOTE,
  TRACE_NOTE,
  countedOn,
  orNull,
  readOn,
  renderDoc,
  sampleNote,
  sourceDate,
  type Built,
  type Ctx,
} from './doc';
import { joinMd, linker, list, mark, section, table } from './md';

export async function alternativesDoc({ api, origin }: Ctx, slug: string): Promise<Built> {
  if (!/^[a-z0-9][a-z0-9._-]*$/.test(slug)) return null;
  const res = await orNull(api.getAlternatives({ slug }));
  if (!res) return null;
  const { data: alt, meta } = res;
  if (alt.slug !== slug) return { redirect: `/alternatives/${alt.slug}.md` };

  const link = linker(origin);
  const isApp = !!alt.app;
  const item = alt.app ?? alt.theme!;
  const name = alt.app ? alt.app.short_name : item.name;
  const all = options(alt);
  const filed = alt.original.listed_under;
  const same = filed ? all.filter((o) => o.listedUnder === filed) : [];
  const closest = (same.length ? same : all).slice(0, 3).map((o) => o.name);
  const kind = alt.category ? jobFor(alt.category).plural : isApp ? 'apps' : 'themes';
  const answer =
    all.length === 0
      ? `We know no other ${isApp ? 'app for this job' : 'theme close to it'} yet.`
      : `The closest to ${name} ${closest.length === 1 ? 'is' : 'are'} ${joinAnd(closest)}, of ${pluralize(all.length, isApp ? 'app' : 'theme')} ${isApp ? 'for the same job' : 'like it'} that we follow. Which one fits depends on why you are looking.`;

  return renderDoc({
    origin,
    path: `/alternatives/${alt.slug}`,
    title: `${name} alternatives`,
    answer,
    dates: [
      countedOn(item.usage.as_of),
      readOn(
        isApp ? 'App Store listings' : 'Theme Store pages',
        sourceDate(meta, isApp ? 'shopify-app-store' : 'shopify-theme-store'),
      ),
    ],
    json: `/api/v1/alternatives/${alt.slug}`,
    body: [
      section(
        'Pick by reason',
        list(
          lookingFor(alt, all).map(
            (l) =>
              mark`**${l.title}**: ${l.now} ${joinMd(
                l.picks.map((p) => mark`${link(p.option.name, p.option.href)} (${p.fact})`),
              )}.`,
          ),
        ),
      ),
      section(
        `All ${all.length === 1 ? 'of them' : `${all.length} of them`}, next to ${name}`,
        table(
          [
            isApp ? 'App' : 'Theme',
            'Price',
            isApp ? 'App Store rating' : 'Theme Store reviews',
            'Stores we found it on',
            isApp ? `Stores running it and ${name}` : 'Why it is close',
            `Where it beats ${name}`,
            'Side by side',
          ],
          all.map((o) => [
            link(o.name, o.href),
            o.ticket ?? PRICE_UNKNOWN,
            o.rating ?? RATING_UNKNOWN,
            o.stores,
            isApp ? o.sharedStores : o.close,
            o.better
              .map((r) => `${sentenceCase(r.want)} (${r.fact.replace(/\.$/, '')})`)
              .join('. '),
            o.compareHref ? link(`${name} and ${o.name}`, o.compareHref) : null,
          ]),
        ),
      ),
      section(
        'Related',
        list([
          link(isApp ? name : `${name} theme`, item.href),
          alt.category ? mark`All ${link(kind, alt.category.href)}` : null,
          ...alt.comparisons.map((c) => link(c.title, c.href)),
        ]),
      ),
    ],
    counted: [
      sampleNote(item.usage.denominator),
      isApp ? TRACE_NOTE : null,
      isApp ? APP_STORE_NOTE : THEME_STORE_NOTE,
    ],
  });
}
