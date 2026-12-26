#!/usr/bin/env node
/// <reference types="node" />
/**
 * Tells Bing, Yandex and the other IndexNow engines which pages changed, after a deploy or a data
 * update. (Google does not take part; it reads the sitemaps.) It reads the live sitemaps, compares
 * them with what was sent last time, and prints the difference. Nothing is sent without --submit.
 *
 *   node scripts/ops/indexnow.ts --base https://<domain>              # dry run
 *   node scripts/ops/indexnow.ts --base https://<domain> --submit     # sends, then remembers it
 *
 * Options: --since 2026-12-01 (pages changed on or after that day, instead of the comparison),
 * --state <file> (default .data/indexnow/<host>.json). The key comes from INDEXNOW_KEY, the same
 * value the site serves at /<key>.txt.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { isIndexNowKey } from '../../src/lib/indexnow.ts';

export const ENDPOINT = 'https://api.indexnow.org/indexnow';
/** The protocol takes this many addresses in one message. */
export const BATCH = 10_000;

/** Address → day it last changed ("" when the sitemap gives none). */
export type Pages = Record<string, string>;
export type ReadText = (url: string) => Promise<string>;

const unescape = (s: string) =>
  s
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&apos;', "'")
    .replaceAll('&amp;', '&');

const entries = (xml: string, tag: 'sitemap' | 'url'): [string, string][] =>
  [...xml.matchAll(new RegExp(`<${tag}>(.*?)</${tag}>`, 'gs'))].flatMap(([, inner = '']) => {
    const loc = /<loc>([^<]+)<\/loc>/.exec(inner)?.[1];
    return loc ? [[unescape(loc.trim()), /<lastmod>([^<]+)</.exec(inner)?.[1] ?? '']] : [];
  });

/** Every page of the site's own origin in its sitemaps. */
export async function readSitemaps(base: string, read: ReadText): Promise<Pages> {
  const { origin } = new URL(base);
  const own = (url: string) => new URL(url).origin === origin;
  const maps = entries(await read(`${origin}/sitemap.xml`), 'sitemap').map(([loc]) => loc);
  const pages: Pages = {};
  for (const map of maps.filter(own))
    for (const [loc, day] of entries(await read(map), 'url')) if (own(loc)) pages[loc] = day;
  return pages;
}

export interface Changes {
  added: string[];
  changed: string[];
  /** Gone from the sitemaps: engines are told too, so they drop the page. */
  removed: string[];
}
export function compare(now: Pages, before: Pages): Changes {
  return {
    added: Object.keys(now).filter((u) => !(u in before)),
    changed: Object.keys(now).filter((u) => u in before && now[u] !== before[u]),
    removed: Object.keys(before).filter((u) => !(u in now)),
  };
}
export const changedSince = (now: Pages, day: string): string[] =>
  Object.keys(now).filter((u) => (now[u] ?? '') >= day);

export interface Message {
  host: string;
  key: string;
  keyLocation: string;
  urlList: string[];
}
export function messages(base: string, key: string, urls: readonly string[]): Message[] {
  const { host, origin } = new URL(base);
  const out: Message[] = [];
  for (let i = 0; i < urls.length; i += BATCH)
    out.push({
      host,
      key,
      keyLocation: `${origin}/${key}.txt`,
      urlList: urls.slice(i, i + BATCH),
    });
  return out;
}

/** Why the site must not be announced yet, or null. */
export async function blocker(base: string, key: string, read: ReadText): Promise<string | null> {
  const { origin, protocol } = new URL(base);
  if (protocol !== 'https:') return 'IndexNow needs the public https address of the site.';
  if (/^\s*Disallow:\s*\/\s*$/m.test(await read(`${origin}/robots.txt`)))
    return 'robots.txt closes the whole site (a preview build). Announce the live domain only.';
  const served = await read(`${origin}/${key}.txt`).catch(() => '');
  return served.trim() === key
    ? null
    : 'The site does not serve this key. Set INDEXNOW_KEY on the Worker to the same value first.';
}

const readText: ReadText = async (url) => {
  const res = await fetch(url, { headers: { 'Cache-Control': 'no-cache' } });
  if (!res.ok) throw new Error(`${url} answered ${res.status}`);
  return res.text();
};

const MEANING: Record<number, string> = {
  400: 'the message was not understood',
  403: 'the key was not accepted',
  422: 'an address is not on this host',
  429: 'too many messages, try again later',
};

async function main(): Promise<number> {
  const { values } = parseArgs({
    options: {
      base: { type: 'string' },
      since: { type: 'string' },
      state: { type: 'string' },
      submit: { type: 'boolean', default: false },
    },
  });
  if (!values.base || (values.since && !/^\d{4}-\d{2}-\d{2}$/.test(values.since))) {
    console.error('Usage: indexnow.ts --base https://<domain> [--since YYYY-MM-DD] [--submit]');
    return 2;
  }
  const { origin, host } = new URL(values.base);
  const state = resolve(values.state ?? `.data/indexnow/${host.replace(/[^\w.-]/g, '_')}.json`);
  const before: Pages | null = existsSync(state)
    ? (JSON.parse(readFileSync(state, 'utf8')) as Pages)
    : null;

  const now = await readSitemaps(origin, readText);
  const total = Object.keys(now).length;
  if (total === 0) {
    console.error(`No pages of ${origin} in its sitemaps. Was the site built for another address?`);
    return 1;
  }
  const diff = compare(now, before ?? {});
  const urls = values.since
    ? changedSince(now, values.since)
    : [...diff.added, ...diff.changed, ...diff.removed];
  console.log(
    values.since
      ? `${total} pages in the sitemaps, ${urls.length} changed since ${values.since}.`
      : `${total} pages in the sitemaps${before ? '' : ', nothing sent before'}: ${diff.added.length} new, ${diff.changed.length} changed, ${diff.removed.length} gone.`,
  );
  for (const url of urls.slice(0, 20)) console.log(`  ${url}`);
  if (urls.length > 20) console.log(`  and ${urls.length - 20} more`);
  if (urls.length === 0) return 0;
  if (!values.submit) {
    console.log('Dry run: nothing was sent. Add --submit to send it.');
    return 0;
  }

  const key = process.env.INDEXNOW_KEY;
  if (!isIndexNowKey(key)) {
    console.error('INDEXNOW_KEY is missing or is not 8 to 128 letters, digits and hyphens.');
    return 1;
  }
  const stop = await blocker(origin, key, readText);
  if (stop) {
    console.error(stop);
    return 1;
  }
  for (const message of messages(origin, key, urls)) {
    const res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify(message),
    });
    if (res.status !== 200 && res.status !== 202) {
      console.error(`Not accepted: ${res.status}, ${MEANING[res.status] ?? 'unknown reason'}.`);
      return 1;
    }
    console.log(`Sent ${message.urlList.length} addresses (${res.status}).`);
  }
  mkdirSync(dirname(state), { recursive: true });
  writeFileSync(state, JSON.stringify(now, null, 1));
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href)
  process.exit(await main());
