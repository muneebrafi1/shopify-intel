import { describe, expect, it, vi } from 'vitest';
import { PAGES, htmlResponse } from '../../src/server/detect/dev-stores.ts';
import {
  detectorUserAgent,
  readRobots,
  readStorePage,
  type FetchOptions,
} from '../../src/server/detect/fetch-store.ts';

type Route = (init: RequestInit | undefined) => Response | Promise<Response>;
const go =
  (to: string, status = 301) =>
  () =>
    new Response(null, { status, headers: { Location: to } });
const robotsTxt = (text: string) => () => new Response(text);

/** A fake web: exact URL → response. Unknown robots.txt files are 404, everything else fails. */
function web(routes: Record<string, Route>) {
  const calls: string[] = [];
  const fetcher = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    calls.push(url);
    expect(init?.redirect).toBe('manual');
    const route = routes[url];
    if (route) return route(init);
    if (url.endsWith('/robots.txt')) return new Response('', { status: 404 });
    throw new TypeError('fetch failed');
  });
  return { calls, fetcher: fetcher as unknown as typeof fetch };
}
const read = (host: string, routes: Record<string, Route>, opts: Partial<FetchOptions> = {}) => {
  const w = web(routes);
  return readStorePage(host, { fetcher: w.fetcher, site: 'https://vitrine.example', ...opts }).then(
    (page) => ({ page, calls: w.calls, fetcher: w.fetcher }),
  );
};
const DAWN = () => htmlResponse(PAGES.dawn);

describe('readStorePage', () => {
  it('asks robots.txt first, then opens the home page as our crawler', async () => {
    const { page, calls, fetcher } = await read('brand.com', { 'https://brand.com/': DAWN });
    expect(page).toMatchObject({ ok: true, url: 'https://brand.com/', truncated: false });
    expect(calls).toEqual(['https://brand.com/robots.txt', 'https://brand.com/']);
    const init = vi.mocked(fetcher).mock.calls[1]![1]!;
    const agent = (init.headers as Record<string, string>)['User-Agent'];
    expect(agent).toBe(detectorUserAgent('https://vitrine.example'));
    expect(agent).toMatch(/Bot\/1\.0; \+https:\/\/vitrine\.example\/methodology#crawler\)$/);
  });

  it('follows a redirect to www and asks its robots.txt only once', async () => {
    const { page, calls } = await read('brand.com', {
      'https://brand.com/robots.txt': go('https://www.brand.com/robots.txt'),
      'https://www.brand.com/robots.txt': robotsTxt('User-agent: *\nDisallow: /admin'),
      'https://brand.com/': go('http://www.brand.com/', 302),
      'https://www.brand.com/': DAWN,
    });
    expect(page).toMatchObject({ ok: true, url: 'https://www.brand.com/' });
    expect(calls).toHaveLength(4);
  });

  it('stays out when robots.txt says so, for everyone or for us', async () => {
    for (const text of ['User-agent: *\nDisallow: /', 'User-agent: VitrineBot\nDisallow: /']) {
      const { page, calls } = await read('brand.com', {
        'https://brand.com/robots.txt': robotsTxt(text),
        'https://brand.com/': DAWN,
      });
      expect(page).toEqual({ ok: false, reason: 'robots' });
      expect(calls).toEqual(['https://brand.com/robots.txt']);
    }
  });

  it('checks robots.txt of the site a store moved to', async () => {
    const { page } = await read('old.com', {
      'https://old.com/': go('https://new.com/'),
      'https://new.com/robots.txt': robotsTxt('User-agent: *\nDisallow: /'),
      'https://new.com/': DAWN,
    });
    expect(page).toEqual({ ok: false, reason: 'robots' });
  });

  it('does not open a store whose robots.txt fails', async () => {
    const { page, calls } = await read('brand.com', {
      'https://brand.com/robots.txt': () => new Response('', { status: 503 }),
      'https://brand.com/': DAWN,
    });
    expect(page).toEqual({ ok: false, reason: 'robots-unavailable', status: 503 });
    expect(calls).toHaveLength(1);
  });

  it('never follows a redirect off the public web', async () => {
    for (const to of [
      'http://127.0.0.1/',
      'https://localhost/',
      'http://169.254.169.254/latest/meta-data/',
      'https://[::1]/',
      'http://2130706433/',
      'https://db.internal/',
      'https://brand.com:8443/',
      'https://user:pw@brand.com/',
      'ftp://brand.com/',
      'file:///etc/passwd',
      'https://us.example-host.dev/',
      `https://brand.com/${'a'.repeat(400)}`,
    ]) {
      const { page, calls } = await read(
        'brand.com',
        { 'https://brand.com/': go(to) },
        { ownHosts: ['example-host.dev'] },
      );
      expect(page, to).toEqual({ ok: false, reason: 'blocked-redirect' });
      expect(calls, to).toHaveLength(2);
    }
    const viaRobots = await read('brand.com', {
      'https://brand.com/robots.txt': go('http://10.0.0.1/robots.txt'),
      'https://brand.com/': DAWN,
    });
    expect(viaRobots.page).toEqual({ ok: false, reason: 'blocked-redirect' });
  });

  it('asks before visiting another host', async () => {
    const mayVisit = vi.fn(async (host: string) => host !== 'private-owner.com');
    const { page, calls } = await read(
      'brand.com',
      { 'https://brand.com/': go('https://private-owner.com/') },
      { mayVisit },
    );
    expect(page).toEqual({ ok: false, reason: 'no-visit' });
    expect(mayVisit).toHaveBeenCalledWith('private-owner.com');
    expect(calls.some((c) => c.includes('private-owner'))).toBe(false);
  });

  it('gives up after five redirects', async () => {
    const { page, calls } = await read('brand.com', {
      'https://brand.com/': go('/a'),
      'https://brand.com/a': go('/'),
    });
    expect(page).toEqual({ ok: false, reason: 'too-many-redirects' });
    expect(calls.length).toBeLessThanOrEqual(12);
  });

  it('stops reading at the size limit and still has the start of the page', async () => {
    const cancelled = vi.fn();
    let sent = 0;
    const endless = () => {
      const encoder = new TextEncoder();
      const body = new ReadableStream<Uint8Array>({
        pull(c) {
          c.enqueue(encoder.encode(sent === 0 ? PAGES.dawn : 'x'.repeat(10_000)));
          sent += 1;
        },
        cancel: cancelled,
      });
      return new Response(body, { headers: { 'Content-Type': 'text/html' } });
    };
    const { page } = await read(
      'brand.com',
      { 'https://brand.com/': endless },
      { limits: { maxBytes: 50_000 } },
    );
    expect(page).toMatchObject({ ok: true, truncated: true });
    if (page.ok) {
      expect(page.html.length).toBeLessThanOrEqual(50_000);
      expect(page.html).toContain('Shopify.theme');
    }
    expect(cancelled).toHaveBeenCalled();
    expect(sent).toBeLessThan(12);
  });

  it('gives up when the store is too slow, whether it answers or not', async () => {
    const silent = () => new Promise<Response>(() => {});
    const stalls = () =>
      new Response(
        new ReadableStream<Uint8Array>({
          start: (c) => c.enqueue(new TextEncoder().encode('<html>')),
        }),
        { headers: { 'Content-Type': 'text/html' } },
      );
    for (const route of [silent, stalls]) {
      const { page } = await read(
        'brand.com',
        { 'https://brand.com/': route },
        { limits: { totalMs: 40 } },
      );
      expect(page).toEqual({ ok: false, reason: 'timeout' });
    }
  });

  it('tells the failures apart', async () => {
    const status =
      (n: number, headers = {}) =>
      () =>
        new Response('no', { status: n, headers });
    const cases: Array<[Route, object]> = [
      [status(403), { reason: 'bot-check', status: 403 }],
      [status(503, { 'cf-mitigated': 'challenge' }), { reason: 'bot-check', status: 503 }],
      [status(404), { reason: 'http-error', status: 404 }],
      [status(500), { reason: 'http-error', status: 500 }],
      [status(530), { reason: 'unreachable', status: 530 }],
      [
        () => new Response('%PDF', { headers: { 'Content-Type': 'application/pdf' } }),
        { reason: 'not-html' },
      ],
      [() => Promise.reject(new TypeError('fetch failed')), { reason: 'unreachable' }],
    ];
    for (const [route, expected] of cases) {
      const { page } = await read('brand.com', { 'https://brand.com/': route });
      expect(page).toEqual({ ok: false, ...expected });
    }
  });
});

describe('readRobots', () => {
  it('keeps ordinary rules, comments and groups as they are', () => {
    const r = readRobots(
      '# hi\nUser-agent: *\nDisallow: /admin # private\nDisallow: /*?*oseid=*\nAllow: /admin/help\n',
    );
    expect(r.allows('/')).toBe(true);
    expect(r.allows('/admin')).toBe(false);
    expect(r.allows('/admin/help')).toBe(true);
    expect(r.allows('/?a=1&oseid=2')).toBe(false);
    expect(readRobots('User-agent: *\nDisallow: *').allows('/')).toBe(false);
    expect(readRobots('User-agent: *\nDisallow:').allows('/')).toBe(true);
    expect(readRobots('User-agent: *\nDisallow: /*').allows('/en')).toBe(false);
  });

  it('is not slowed down by rules made of wildcards', () => {
    const rule = `Disallow: /${'*a'.repeat(40)}b`;
    const robots = readRobots(`User-agent: *\n${Array(500).fill(rule).join('\n')}`);
    const started = performance.now();
    robots.allows(`/${'a'.repeat(250)}`);
    expect(performance.now() - started).toBeLessThan(1_000);
  });
});
