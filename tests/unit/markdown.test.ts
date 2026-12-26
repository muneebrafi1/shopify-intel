import { afterAll, describe, expect, it } from 'vitest';
import { GUIDES } from '../../src/components/guides/registry.ts';
import { alternativesDoc } from '../../src/server/markdown/alternatives.ts';
import { appCategoryDoc } from '../../src/server/markdown/app-category.ts';
import { appDoc } from '../../src/server/markdown/app.ts';
import { compareDoc } from '../../src/server/markdown/compare.ts';
import type { Built, Ctx, Doc } from '../../src/server/markdown/doc.ts';
import { feedEntries, renderFeed } from '../../src/server/markdown/feed.ts';
import { guideDoc } from '../../src/server/markdown/guide.ts';
import { parseHtml, toMarkdown } from '../../src/server/markdown/html.ts';
import { industryDoc } from '../../src/server/markdown/industry.ts';
import { llmsFullTxt, llmsTxt } from '../../src/server/markdown/llms.ts';
import { escapeText, linker, list, mark, table } from '../../src/server/markdown/md.ts';
import { respond } from '../../src/server/markdown/respond.ts';
import { sectionTypeDoc } from '../../src/server/markdown/section-type.ts';
import { storeDoc } from '../../src/server/markdown/store.ts';
import { teardownDoc } from '../../src/server/markdown/teardown.ts';
import { themeDoc } from '../../src/server/markdown/theme.ts';
import { DETECTIONS, QUALITY } from './helpers/counts.ts';
import { setup } from './helpers/db.ts';

const ORIGIN = 'https://site.test';

describe('markdown writer', () => {
  it('escapes what comes from data and keeps what we wrote', () => {
    expect(escapeText('Buy [now](javascript:x) *today* <b>`x`</b> a|b')).toBe(
      'Buy \\[now\\](javascript:x) \\*today\\* \\<b>\\`x\\`\\</b> a\\|b',
    );
    expect(escapeText('# Heading\n- item')).toBe('\\# Heading - item');
    expect(escapeText('1. First')).toBe('1\\. First');
    expect(escapeText('snake_case and _this_ &amp; that')).toBe(
      'snake_case and \\_this\\_ \\&amp; that',
    );
    expect(escapeText('Global\u2011e\u200b')).toBe('Global-e');
    expect(mark`**${'a*b'}** ${1234} ${null}${mark`_kept_`}`.text).toBe('**a\\*b** 1,234 _kept_');
  });
  it('writes links only to web addresses, and none that can end early', () => {
    const link = linker(ORIGIN);
    expect(link('Dawn', '/themes/dawn').text).toBe(`[Dawn](${ORIGIN}/themes/dawn)`);
    expect(link('A ] b', '/a(b)c').text).toBe(`[A \\] b](${ORIGIN}/a%28b%29c)`);
    expect(link('x', 'javascript:alert(1)').text).toBe('x');
    expect(link('x', null).text).toBe('x');
  });
  it('keeps every table row on one line and drops empty columns', () => {
    expect(table(['A', 'B', 'C'], [['x|y', null, 'two\nlines']])!.text).toBe(
      '| A | C |\n| --- | --- |\n| x\\|y | two lines |',
    );
    expect(table(['A'], [])).toBeNull();
    expect(list([null, ''])).toBeNull();
  });
});

describe('text of our own HTML', () => {
  const read = (html: string) => toMarkdown(parseHtml(html), ORIGIN);
  it('reads prose, lists, tables and links', () => {
    expect(
      read(
        '<h2>1. Why</h2><p>Use <a href="/x">it</a> &amp; <strong>stay</strong>.</p><ul><li>One</li><li><h3>Two</h3><p>More</p></li></ul>',
      ),
    ).toBe(`## 1. Why\n\nUse [it](${ORIGIN}/x) & **stay**.\n\n- One\n- Two: More`);
    expect(
      read(
        '<table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td><a href="/b">b</a></td></tr></table>',
      ),
    ).toBe(`| A | B |\n| --- | --- |\n| 1 | [b](${ORIGIN}/b) |`);
    expect(read('<dl><div><dt>Price</dt><dd>Free</dd></div></dl>')).toBe('- Price: Free');
  });
  it('leaves out scripts, pictures and what is hidden', () => {
    expect(
      read(
        '<p>Seen<span aria-hidden="true"> not</span></p><script>if (a < b) "</p>"</script><nav>no</nav><a href="/s"><img alt="x"></a>',
      ),
    ).toBe('Seen');
  });
  it('cannot be led into markup by the text', () => {
    expect(read('<p>&lt;script&gt; [a](b)</p>')).toBe('\\<script> \\[a\\](b)');
  });
});

describe('pages as text', () => {
  const { db, api } = setup();
  const ctx: Ctx = { api, origin: ORIGIN };
  afterAll(() => db.close());
  const doc = (built: Built): Doc => {
    expect(built).not.toBeNull();
    expect(built).toHaveProperty('body');
    return built as Doc;
  };

  const PAGES: [string, () => Promise<Built>][] = [
    ['/stores/youngla.com', () => storeDoc(ctx, 'youngla.com')],
    ['/themes/prestige', () => themeDoc(ctx, 'prestige')],
    ['/apps/klaviyo', () => appDoc(ctx, 'klaviyo')],
    ['/compare/judgeme-vs-yotpo', () => compareDoc(ctx, 'judgeme-vs-yotpo')],
    ['/compare/dawn-vs-prestige', () => compareDoc(ctx, 'dawn-vs-prestige')],
    ['/alternatives/klaviyo', () => alternativesDoc(ctx, 'klaviyo')],
    ['/alternatives/dawn', () => alternativesDoc(ctx, 'dawn')],
    ['/sections/hero', () => sectionTypeDoc(ctx, 'hero')],
    ['/teardowns/youngla', () => teardownDoc(ctx, 'youngla')],
    ['/stores/category/jewelry', () => industryDoc(ctx, 'jewelry')],
    ['/apps/categories/reviews', () => appCategoryDoc(ctx, 'reviews')],
  ];
  it.each(PAGES)('%s says the answer first and how to cite it', async (path, build) => {
    const { body, path: canonical } = doc(await build());
    expect(canonical).toBe(path);
    const [title, answer, facts] = body.split('\n\n');
    expect(title).toMatch(/^# \S/);
    // The platform's name stays out of our titles.
    expect(title).not.toContain('Shopify');
    expect(answer!.length).toBeGreaterThan(40);
    expect(answer).not.toMatch(/^[#|-]/);
    expect(facts).toContain(`- Page to cite: ${ORIGIN}${path}\n`);
    expect(facts).toMatch(/\d{1,2} \w{3,4} 20\d\d/);
    expect(body).toContain('## How this was counted');
    expect(body).not.toMatch(/undefined|NaN|\[object|\bnull\b|—/);
    // Every link leaves the document with a full address.
    for (const [, href] of body.matchAll(/\]\(([^)]*)\)/g)) expect(href).toMatch(/^https?:\/\//);
    // Tables have as many cells in every row as in the head.
    for (const block of body.split('\n\n').filter((b) => b.startsWith('| '))) {
      const cells = block.split('\n').map((r) => r.replaceAll('\\|', '').split('|').length);
      expect(new Set(cells).size).toBe(1);
    }
  });

  it('states the theme and the number of apps of a store', async () => {
    const seen = DETECTIONS.find((s) => s.domain === 'youngla.com')!;
    const { body } = doc(await storeDoc(ctx, 'youngla.com'));
    expect(body).toContain(`${seen.theme} theme`);
    expect(body).toContain(`${seen.apps.length} apps we could detect`);
  });

  it('gives one address per page', async () => {
    expect(await storeDoc(ctx, 'www.youngla.com')).toEqual({ redirect: '/stores/youngla.com.md' });
    expect(await compareDoc(ctx, 'yotpo-vs-judgeme')).toEqual({
      redirect: '/compare/judgeme-vs-yotpo.md',
    });
    expect(await appCategoryDoc(ctx, 'social-and-video')).toEqual({
      redirect: '/apps/categories/video-and-ugc.md',
    });
  });

  it('has nothing for unknown pages and stores we took down', async () => {
    const hidden = Object.keys(QUALITY.hidden)[0]!;
    for (const built of [
      storeDoc(ctx, hidden),
      storeDoc(ctx, 'not-a-listed-store.com'),
      themeDoc(ctx, 'nope'),
      appDoc(ctx, 'nope'),
      compareDoc(ctx, 'nope-vs-nope'),
      compareDoc(ctx, 'nope'),
      alternativesDoc(ctx, 'nope'),
      sectionTypeDoc(ctx, 'nope'),
      teardownDoc(ctx, 'nope'),
      industryDoc(ctx, 'nope'),
      appCategoryDoc(ctx, 'nope'),
      guideDoc('nope', ORIGIN, async () => '<p></p>'),
    ])
      expect(await built).toBeNull();
  });

  it('reads a guide from its page, and refuses a page it does not know', async () => {
    const guide = GUIDES[0]!;
    const page = `<html><article><div class="guide__answer"><p>Short answer.</p></div>
      <p class="guide__by"><time datetime="2026-12-26">26 Dec</time> Counted on 9 stores, scanned today.</p>
      <div class="guide__body"><section><h2>Why</h2><p>Because.</p></section></div></article></html>`;
    const { body } = doc(await guideDoc(guide.slug, ORIGIN, async () => page));
    expect(body.startsWith(`# ${guide.title}\n\nShort answer.\n`)).toBe(true);
    expect(body).toContain('## Why\n\nBecause.');
    expect(body).toContain('- Counted on 9 stores, scanned today.');
    await expect(guideDoc(guide.slug, ORIGIN, async () => '<p>x</p>')).rejects.toThrow(guide.slug);
  });

  it('describes the site in llms.txt, and in full within reach of one fetch', async () => {
    const short = await llmsTxt(ctx);
    const full = await llmsFullTxt(ctx);
    for (const text of [short, full]) {
      expect(text).toMatch(/^# \S+\n\n> /);
      expect(text).toContain(`${DETECTIONS.length} stores picked by hand`);
      expect(text).not.toMatch(/undefined|NaN|\[object|—/);
      for (const path of ['/data', '/mcp', '/api/v1/openapi.json', '/feed.xml', '/methodology'])
        expect(text).toContain(`${ORIGIN}${path}`);
    }
    expect(short.length).toBeLessThan(20_000);
    expect(full.length).toBeGreaterThan(short.length);
    expect(full.length).toBeLessThan(200_000);
    // Themes, apps, industries and guides have a text version behind every link.
    const paths = [...full.matchAll(/\]\(https:\/\/site\.test(\/[^)]+)\.md\)/g)].map((m) => m[1]!);
    const one = (start: string) => paths.find((p) => p.startsWith(start))!.slice(start.length);
    expect(await themeDoc(ctx, one('/themes/'))).toHaveProperty('body');
    expect(await industryDoc(ctx, one('/stores/category/'))).toHaveProperty('body');
    expect(await appCategoryDoc(ctx, one('/apps/categories/'))).toHaveProperty('body');
    expect(await compareDoc(ctx, one('/compare/'))).toHaveProperty('body');
    expect(await teardownDoc(ctx, one('/teardowns/'))).toHaveProperty('body');
  });

  it('forgets a store that is removed', async () => {
    await db.run("UPDATE stores SET status = 'opted_out' WHERE domain = 'youngla.com'");
    expect(await storeDoc(ctx, 'youngla.com')).toBeNull();
    expect(await teardownDoc(ctx, 'youngla')).toBeNull();
    for (const text of [await llmsTxt(ctx), await llmsFullTxt(ctx)])
      expect(text).not.toContain('youngla');
    expect(renderFeed(await feedEntries(ctx.api), ORIGIN)).not.toContain('youngla');
  });

  it('lists guides and teardowns in the feed, newest first, with the dates of the text', async () => {
    const entries = await feedEntries(ctx.api);
    const xml = renderFeed(entries, ORIGIN);
    expect(entries.filter((e) => e.kind === 'Guide')).toHaveLength(GUIDES.length);
    expect(entries.some((e) => e.kind === 'Teardown')).toBe(true);
    const days = entries.map((e) => e.updated);
    expect(days).toEqual([...days].sort().reverse());
    expect(xml).toContain('<feed xmlns="http://www.w3.org/2005/Atom"');
    expect(xml.match(/<entry>/g)).toHaveLength(entries.length);
    expect(xml.match(/<updated>\d{4}-\d\d-\d\dT00:00:00Z<\/updated>/g)).toHaveLength(
      entries.length + 1,
    );
    const risky = { ...entries[0]!, title: 'A & B <i>' };
    expect(renderFeed([risky], ORIGIN)).toContain('<title>A &amp; B &lt;i&gt;</title>');
  });
});

describe('responses', () => {
  it('keeps the text out of search and points at the page', () => {
    const res = respond({ path: '/themes/dawn', body: '# Dawn\n' }, ORIGIN);
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('text/markdown; charset=utf-8');
    expect(res.headers.get('X-Robots-Tag')).toBe('noindex');
    expect(res.headers.get('Link')).toBe(`<${ORIGIN}/themes/dawn>; rel="canonical"`);
    expect(res.headers.get('Cache-Control')).toMatch(/^public, .*s-maxage=[1-9]/);
  });
  it('redirects and says when there is no page', () => {
    const moved = respond({ redirect: '/stores/a.com.md' }, ORIGIN);
    expect([moved.status, moved.headers.get('Location')]).toEqual([301, '/stores/a.com.md']);
    const none = respond(null, ORIGIN);
    expect(none.status).toBe(404);
    expect(none.headers.get('Cache-Control')).toBeNull();
  });
});
