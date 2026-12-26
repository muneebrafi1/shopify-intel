/**
 * The sentences the store, industry and theme pages build from the data: what stands out about a
 * store, when to pick a theme, and the questions with their answers. Checked against the API for
 * every industry and theme, and for a slice of the stores.
 */
import { afterAll, describe, expect, it } from 'vitest';
import { appCountLine, standout } from '../../src/components/stores/standout.ts';
import { industryQuestions, storeQuestions } from '../../src/components/stores/questions.ts';
import { industryFinding, industryWord } from '../../src/components/stores/industries.ts';
import { isBuildName, themeKind, themeName } from '../../src/components/stores/query.ts';
import { themeQuestions } from '../../src/components/themes/questions.ts';
import { themeVerdict } from '../../src/components/themes/verdict.ts';
import { pairKey, trayData } from '../../src/components/themes/compare-data.ts';
import type { Question } from '../../src/lib/seo.ts';
import { setup } from './helpers/db.ts';

const { db, api } = setup();
afterAll(() => db.close());

/** No holes in a sentence, no joined-up signs, and it ends like one. */
const sound = (text: string) => {
  expect(text).not.toMatch(/undefined|null|NaN|\[object|  | ,| \.|→|·/);
  expect(text).toMatch(/[.?!]$/);
};
const soundQuestions = (questions: Question[]) => {
  expect(questions.length).toBeLessThanOrEqual(6);
  expect(new Set(questions.map((x) => x.q)).size).toBe(questions.length);
  for (const { q, a, href, linkLabel } of questions) {
    expect(q).toMatch(/\?$/);
    sound(a);
    expect(!!href).toBe(!!linkLabel);
  }
};

describe('what stands out about a store', () => {
  it('only says what the counts show', async () => {
    const { data } = await api.listStores({ limit: 60, facets: false });
    const seen = new Set<string>();
    for (const item of data.items.filter((s) => s.category)) {
      const [detail, insights] = await Promise.all([
        api.getStore({ domain: item.domain }),
        api.getInsights({ category: item.category!.slug }),
      ]);
      const here = `${industryWord(item.category!)} stores`;
      const result = standout(item.display_name, detail.data, insights.data, here);
      if (insights.data.sample.stores < 30) {
        expect(result).toBeNull();
        continue;
      }
      sound(result!.count);
      const jobs = new Map(insights.data.jobs.map((j) => [j.category.href, j]));
      const filled = new Set(detail.data.apps.groups.flatMap((g) => g.category?.href ?? []));
      expect(result!.findings.length).toBeLessThanOrEqual(4);
      for (const f of result!.findings) {
        seen.add(f.kind);
        sound(f.text);
        expect(f.text).toContain(`${Math.round(f.share * 100)}% of ${here}`);
        // A job it leaves out is one it really has no app for, and most of the others do.
        if (f.kind === 'missing') {
          expect(filled.has(f.href)).toBe(false);
          expect(jobs.get(f.href)!.share).toBe(f.share);
        } else
          expect(detail.data.apps.groups.flatMap((g) => g.apps.map((a) => a.href))).toContain(
            f.href,
          );
      }
      soundQuestions(
        storeQuestions({
          title: item.display_name,
          detail: detail.data,
          kind: themeKind(item),
          theme: themeName(item.theme),
          themeCents: null,
          cost: null,
          similar: detail.data.similar,
          word: industryWord(item.category!),
          hub: item.category!.href,
        }),
      );
    }
    expect(seen).toContain('missing');
    expect(seen).toContain('rare');
  });

  it('compares the number of apps in plain words', () => {
    expect(appCountLine('Glossier', 6, 8, 'beauty store')).toBe(
      'Glossier runs 6 apps we can detect. A typical beauty store we picked runs 8.',
    );
    expect(appCountLine('Glossier', 8, 8, 'beauty store')).toContain('the same number');
    expect(appCountLine('Glossier', 0, 8, 'beauty store')).toContain('found no apps');
  });
});

describe('industries', () => {
  it('each open with a finding and answer their questions', async () => {
    const { industries } = (await api.getInsights({})).data;
    for (const industry of industries) {
      const { data } = await api.getInsights({ category: industry.slug });
      const here = `${industryWord(industry)} stores`;
      const finding = industryFinding(data, here);
      if (finding) sound(finding);
      const questions = industryQuestions(data, here, `a ${industryWord(industry)} store`);
      soundQuestions(questions);
      expect(questions.length).toBeGreaterThanOrEqual(3);
    }
  });
});

describe('themes', () => {
  it('have reasons to pick them and reasons not to, each with its evidence', async () => {
    const all = (await api.listThemes({ evidence: true, limit: 100, facets: false })).data.items;
    const { industries } = (await api.getInsights({})).data;
    for (const { slug } of all) {
      const { data: detail } = await api.getTheme({ slug, stores_limit: 0 });
      const { pick, skip } = themeVerdict(detail, all, industries);
      expect(pick.length, slug).toBeGreaterThan(0);
      expect(skip.length, slug).toBeGreaterThan(0);
      for (const r of [...pick, ...skip]) {
        sound(r.text);
        expect(r.title).toMatch(/^You /);
        // Never sends a reader to the page they are on.
        expect(r.href).not.toBe(detail.theme.href);
      }
      soundQuestions(
        themeQuestions(
          detail,
          detail.curated_stores.map((c) => c.store.display_name),
        ),
      );
    }
  });

  it('give the compare tray every theme and every pair with a page', async () => {
    const all = (await api.listThemes({ evidence: true, limit: 100, facets: false })).data.items;
    const pairs = (await api.listComparisons({ kind: 'theme', limit: 200 })).data.items;
    const data = trayData(all, pairs);
    expect(data.themes).toHaveLength(all.length);
    for (const t of data.themes) expect(t.has).toHaveLength(data.needs.length);
    for (const p of pairs) expect(data.pairs[pairKey(p.b.slug, p.a.slug)]).toBe(p.href);
  });

  it('tell a theme one can buy from the name of a build', () => {
    for (const name of [
      'Themekit template theme',
      'Shopify Starter Theme',
      'BAO Boilerplate',
      'on/Sight Base Theme',
      'Hyperice Theme',
      'iamota Theme Foundation',
      'By Association Only',
      'Tuckernuck Redesign',
      'Milani 2019',
      'Blunt - SA',
      'www.uaudio.com',
    ])
      expect(isBuildName(name), name).toBe(true);
    for (const name of [
      'Pipeline',
      'Palo Alto',
      'Baseline',
      'Framework',
      'Be Yours',
      'Focal',
      'Local',
    ])
      expect(isBuildName(name), name).toBe(false);
    const kind = (display_name: string, name: string) =>
      themeKind({ domain: 'example.com', display_name, theme: { name, label: name } });
    expect(kind('Partake Foods', 'Partake (hasmerit)')).toBe('custom');
    expect(kind('Local Eclectic', 'Local')).toBe('named');
  });
});
