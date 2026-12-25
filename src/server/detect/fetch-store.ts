/**
 * One polite visit to a store's home page, for the theme detector.
 *
 * Same manners as the scheduled crawler (src/server/crawl/scheduled.ts): our own user agent,
 * robots.txt read first and obeyed, a bot check is a no. On top of that, because a visitor picks
 * the host: redirects are followed by hand and every hop is checked like the first address
 * (address.ts), one deadline covers the whole visit, and reading stops at `maxBytes`.
 */
import { parseRobots, ROBOTS_TOKEN, type Robots } from '../../lib/robots.ts';
import { hostProblem } from './address.ts';

export type FetchFailure =
  | 'robots'
  | 'robots-unavailable'
  | 'bot-check'
  | 'timeout'
  | 'unreachable'
  | 'http-error'
  | 'not-html'
  | 'too-many-redirects'
  | 'blocked-redirect'
  | 'no-visit';

export type PageRead =
  | { ok: true; url: string; html: string; headers: Headers; truncated: boolean }
  | { ok: false; reason: FetchFailure; status?: number };

export interface FetchLimits {
  totalMs: number;
  maxBytes: number;
  maxRedirects: number;
  robotsMaxBytes: number;
}
export const FETCH_LIMITS: FetchLimits = {
  totalMs: 8_000,
  maxBytes: 2_000_000,
  maxRedirects: 5,
  robotsMaxBytes: 100_000,
};
/** Every request of one visit, robots.txt and redirects included. */
const MAX_REQUESTS = 12;

export interface FetchOptions {
  fetcher: typeof fetch;
  /** Our own origin, for the user agent's contact page. */
  site: string;
  ownHosts?: readonly string[];
  /** Asked before any request to a host other than the first one (owners who opted out). */
  mayVisit?: (host: string) => Promise<boolean>;
  limits?: Partial<FetchLimits>;
}

/** The crawler's user agent, so a store's robots.txt rules for us count here too. */
export const detectorUserAgent = (site: string): string =>
  `Mozilla/5.0 (compatible; ${ROBOTS_TOKEN}/1.0; +${new URL('/methodology#crawler', site).href})`;

/** Home pages live at short paths ("/", "/en-gb", "/password"). */
const MAX_PATH = 256;

/**
 * parseRobots turns each rule into a pattern, and a pattern with many wildcards can take very
 * long to match. A trailing wildcard changes nothing, so it goes; a Disallow is cut after its
 * second wildcard, which blocks more, never less; an Allow with that many is dropped, because
 * cutting it would allow more than the owner wrote.
 */
export function readRobots(text: string): Robots {
  const lines = text.split(/\r?\n/).flatMap((line) => {
    const m = /^\s*(allow|disallow)\s*:\s*([^#]*)/i.exec(line);
    const path = m?.[2]?.trim().replace(/\*{2,}/g, '*');
    if (!m || !path) return [line];
    const parts = (path.length > 1 ? path.replace(/\*$/, '') : path).split('*');
    if (parts.length <= 3) return [`${m[1]}: ${parts.join('*')}`];
    return m[1]!.toLowerCase() === 'disallow' ? [`Disallow: ${parts.slice(0, 3).join('*')}`] : [];
  });
  return parseRobots(lines.join('\n'));
}

class Stop extends Error {
  readonly failure: FetchFailure;
  readonly status: number | undefined;
  constructor(failure: FetchFailure, status?: number) {
    super(failure);
    this.failure = failure;
    this.status = status;
  }
}

const isRedirect = (status: number) => [301, 302, 303, 307, 308].includes(status);
const drop = (res: Response) => void res.body?.cancel().catch(() => {});

export async function readStorePage(host: string, opts: FetchOptions): Promise<PageRead> {
  const limits = { ...FETCH_LIMITS, ...opts.limits };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), limits.totalMs);
  const deadline = new Promise<never>((_, reject) => {
    controller.signal.addEventListener('abort', () => reject(new Stop('timeout')), { once: true });
  });
  deadline.catch(() => {});
  const timed = <T>(work: Promise<T>): Promise<T> => Promise.race([work, deadline]);

  const userAgent = detectorUserAgent(opts.site);
  const cleared = new Set([host]);
  let requests = 0;

  /** Validates a redirect target; http is upgraded, anything that is not a public site stops us. */
  const nextUrl = async (location: string | null, from: URL): Promise<URL> => {
    let to: URL;
    try {
      to = new URL(location ?? '', from);
    } catch {
      throw new Stop('blocked-redirect');
    }
    if (to.protocol === 'http:' && !to.port) to.protocol = 'https:';
    if (
      !location ||
      to.pathname.length + to.search.length > MAX_PATH ||
      to.protocol !== 'https:' ||
      to.port ||
      to.username ||
      to.password ||
      hostProblem(to.hostname, opts.ownHosts)
    )
      throw new Stop('blocked-redirect');
    to.hash = '';
    if (!cleared.has(to.hostname)) {
      if (opts.mayVisit && !(await timed(opts.mayVisit(to.hostname)))) throw new Stop('no-visit');
      cleared.add(to.hostname);
    }
    return to;
  };

  const request = async (url: URL, accept: string): Promise<Response> => {
    requests += 1;
    if (requests > MAX_REQUESTS) throw new Stop('too-many-redirects');
    try {
      return await timed(
        opts.fetcher(url.href, {
          headers: {
            'User-Agent': userAgent,
            Accept: accept,
            'Accept-Language': 'en-US,en;q=0.9',
          },
          redirect: 'manual',
          signal: controller.signal,
        }),
      );
    } catch (e) {
      if (e instanceof Stop) throw e;
      throw new Stop(controller.signal.aborted ? 'timeout' : 'unreachable');
    }
  };

  const readText = async (res: Response, maxBytes: number) => {
    const reader = res.body?.getReader();
    if (!reader) return { text: '', truncated: false };
    const decoder = new TextDecoder();
    let text = '';
    let left = maxBytes;
    try {
      while (left > 0) {
        const { done, value } = await timed(reader.read());
        if (done) return { text: text + decoder.decode(), truncated: false };
        const chunk = value.byteLength > left ? value.subarray(0, left) : value;
        text += decoder.decode(chunk, { stream: true });
        left -= chunk.byteLength;
      }
      return { text, truncated: true };
    } catch (e) {
      if (e instanceof Stop) throw e;
      throw new Stop(controller.signal.aborted ? 'timeout' : 'unreachable');
    } finally {
      void reader.cancel().catch(() => {});
    }
  };

  const robotsByHost = new Map<string, Robots | null>();
  const robotsFor = async (hostname: string): Promise<Robots | null> => {
    const known = robotsByHost.get(hostname);
    if (known !== undefined) return known;
    let url = new URL(`https://${hostname}/robots.txt`);
    let robots: Robots | null = null;
    for (let hop = 0; ; hop++) {
      const res = await request(url, 'text/plain,*/*;q=0.5');
      if (isRedirect(res.status) && hop < 3) {
        drop(res);
        url = await nextUrl(res.headers.get('Location'), url);
        continue;
      }
      if (res.status >= 520 && res.status <= 530) throw new Stop('unreachable', res.status);
      if (res.status >= 500) throw new Stop('robots-unavailable', res.status);
      if (res.ok) robots = readRobots((await readText(res, limits.robotsMaxBytes)).text);
      else drop(res);
      break;
    }
    robotsByHost.set(hostname, robots);
    // brand.com/robots.txt that redirects to www.brand.com/robots.txt answers for both.
    if (url.pathname === '/robots.txt') robotsByHost.set(url.hostname, robots);
    return robots;
  };

  try {
    let url = new URL(`https://${host}/`);
    for (let hop = 0; ; hop++) {
      const robots = await robotsFor(url.hostname);
      if (robots && !robots.allows(url.pathname + url.search)) throw new Stop('robots');
      const res = await request(url, 'text/html,application/xhtml+xml');
      if (isRedirect(res.status)) {
        drop(res);
        if (hop >= limits.maxRedirects) throw new Stop('too-many-redirects');
        url = await nextUrl(res.headers.get('Location'), url);
        continue;
      }
      if (!res.ok) {
        drop(res);
        if (res.headers.has('cf-mitigated') || res.status === 403 || res.status === 429)
          throw new Stop('bot-check', res.status);
        if (res.status >= 520 && res.status <= 530) throw new Stop('unreachable', res.status);
        throw new Stop('http-error', res.status);
      }
      const type = res.headers.get('Content-Type') ?? '';
      if (type && !/^\s*(?:text\/html|application\/xhtml\+xml)/i.test(type)) {
        drop(res);
        throw new Stop('not-html');
      }
      const { text, truncated } = await readText(res, limits.maxBytes);
      return { ok: true, url: url.href, html: text, headers: res.headers, truncated };
    }
  } catch (e) {
    const failure = e instanceof Stop ? e : new Stop('unreachable');
    return failure.status === undefined
      ? { ok: false, reason: failure.failure }
      : { ok: false, reason: failure.failure, status: failure.status };
  } finally {
    clearTimeout(timer);
    // Ends anything still open (a response that arrived after we gave up).
    controller.abort();
  }
}
