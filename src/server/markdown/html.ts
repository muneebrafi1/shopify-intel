/**
 * Reads the article out of a page we rendered ourselves and writes it as markdown. Guides mix prose
 * with counts worked out while the page renders, so their HTML is the one complete copy of the
 * text. This is not a general converter: it knows the elements our guides use, leaves out pictures,
 * scripts and what is hidden from screen readers, and expects well-formed markup.
 */
import { absolute, escapeInline, escapeStart } from './md';

const VOID = new Set(['br', 'hr', 'img', 'input', 'link', 'meta', 'source', 'wbr', 'col', 'track']);
/** Elements with nothing to read. */
const SILENT = new Set(['script', 'style', 'svg', 'template', 'nav', 'button', 'form', 'video']);
const BLOCK = new Set(
  'address article aside blockquote dd div dl dt figcaption figure footer header li main ol p section table tbody td tfoot th thead tr ul h1 h2 h3 h4 h5 h6 pre'.split(
    ' ',
  ),
);
const NAMED: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};
const decode = (text: string): string =>
  text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name: string) => {
    if (name[0] !== '#') return NAMED[name.toLowerCase()] ?? whole;
    const code = /^#x/i.test(name) ? Number.parseInt(name.slice(2), 16) : Number(name.slice(1));
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
  });

export interface Element {
  tag: string;
  attrs: Record<string, string>;
  children: (Element | string)[];
}

function readAttrs(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of text.matchAll(/([^\s=/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g))
    out[m[1]!.toLowerCase()] = decode(m[2] ?? m[3] ?? m[4] ?? '');
  return out;
}

/** A tree of the markup. Unknown closing tags are ignored; what is left open closes at the end. */
export function parseHtml(html: string): Element {
  const root: Element = { tag: '#root', attrs: {}, children: [] };
  const open: Element[] = [root];
  const top = () => open[open.length - 1]!;
  const TOKEN =
    /<!--[\s\S]*?-->|<!doctype[^>]*>|<(\/)?([a-z][a-z0-9-]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>/gi;
  let at = 0;
  let m: RegExpExecArray | null;
  while ((m = TOKEN.exec(html))) {
    if (m.index > at) top().children.push(decode(html.slice(at, m.index)));
    at = TOKEN.lastIndex;
    const tag = m[2]?.toLowerCase();
    if (!tag) continue;
    if (m[1]) {
      const i = open.findLastIndex((e) => e.tag === tag);
      if (i > 0) open.length = i;
      continue;
    }
    const el: Element = { tag, attrs: readAttrs(m[3] ?? ''), children: [] };
    top().children.push(el);
    if (tag === 'script' || tag === 'style') {
      const end = html.toLowerCase().indexOf(`</${tag}`, at);
      at = end < 0 ? html.length : html.indexOf('>', end) + 1;
      TOKEN.lastIndex = at;
    } else if (!VOID.has(tag) && !/\/\s*$/.test(m[3] ?? '')) open.push(el);
  }
  if (at < html.length) top().children.push(decode(html.slice(at)));
  return root;
}

export const hasClass = (el: Element, name: string): boolean =>
  (el.attrs.class ?? '').split(/\s+/).includes(name);

export function find(el: Element, test: (e: Element) => boolean): Element | null {
  for (const c of el.children) {
    if (typeof c === 'string') continue;
    const hit = test(c) ? c : find(c, test);
    if (hit) return hit;
  }
  return null;
}

const isSilent = (el: Element) =>
  SILENT.has(el.tag) || el.attrs['aria-hidden'] === 'true' || 'hidden' in el.attrs;

/** What to put around the text of an element with this class, where the page shows a gap or a box. */
const AROUND: Record<string, readonly [string, string]> = {
  bars__note: [' (', ')'],
  bars__value: [': ', ''],
  tag__label: ['', ':'],
  tag: [' (', ')'],
};

export function toMarkdown(root: Element, origin: string, skip = (_: Element) => false): string {
  /** Text and inline marks on one line. Neighboring elements never run together: "Dawn" "Free". */
  const line = (nodes: Element['children']): string =>
    nodes
      .reduce<string>((out, node) => {
        if (typeof node === 'string') return out + escapeInline(node);
        if (isSilent(node) || skip(node)) return out;
        if (node.tag === 'br') return `${out} `;
        const text = line(node.children);
        if (!text) return out;
        const piece =
          node.tag === 'a'
            ? linked(text, node.attrs.href)
            : node.tag === 'strong' || node.tag === 'b'
              ? `**${text}**`
              : node.tag === 'code'
                ? `\`${plain(node).replaceAll('`', '')}\``
                : text;
        const around = Object.entries(AROUND).find(([name]) => hasClass(node, name))?.[1];
        if (around)
          return out.trim()
            ? `${out.trimEnd()}${around[0]}${piece}${around[1]}`
            : `${piece}${around[1].replace(')', '')}`;
        const touching = node.tag !== 'a' && node.tag !== 'strong' && node.tag !== 'code';
        return `${out}${touching && /\S$/.test(out) && /^[\p{L}\p{N}$["“]/u.test(piece) ? ' ' : ''}${piece}`;
      }, '')
      .replace(/\s+/g, ' ')
      .trim();
  const plain = (el: Element): string =>
    el.children.map((c) => (typeof c === 'string' ? c : plain(c))).join('');
  const linked = (text: string, href: string | undefined): string => {
    const url = href && !href.startsWith('#') ? absolute(href, origin) : null;
    return url ? `[${text}](${url})` : text;
  };

  const rows = (el: Element): string => {
    const all: Element[] = [];
    const walk = (e: Element) => {
      for (const c of e.children) if (typeof c !== 'string') c.tag === 'tr' ? all.push(c) : walk(c);
    };
    walk(el);
    const cells = all.map((tr) =>
      tr.children.flatMap((c) => (typeof c === 'string' ? [] : [line(c.children)])),
    );
    const [head, ...body] = cells;
    if (!head || body.length === 0) return '';
    const row = (c: string[]) => `| ${head.map((_, i) => c[i] ?? '').join(' | ')} |`;
    return [row(head), `|${head.map(() => ' --- |').join('')}`, ...body.map(row)].join('\n');
  };

  /** Blocks of an element; loose inline content between them becomes a paragraph. */
  const blocks = (el: Element): string[] => {
    const out: string[] = [];
    let loose: Element['children'] = [];
    const flush = () => {
      const text = line(loose);
      if (text) out.push(escapeStart(text));
      loose = [];
    };
    for (const c of el.children) {
      if (typeof c === 'string' || !(BLOCK.has(c.tag) || hasBlock(c))) {
        loose.push(c);
        continue;
      }
      flush();
      if (isSilent(c) || skip(c)) continue;
      const heading = /^h([1-6])$/.exec(c.tag);
      if (heading) {
        const text = line(c.children);
        if (text) out.push(`${'#'.repeat(Number(heading[1]))} ${text}`);
      } else if (c.tag === 'p') {
        const text = line(c.children);
        if (text) out.push(escapeStart(text));
      } else if (c.tag === 'dl') out.push(terms(c));
      else if (c.tag === 'figcaption') {
        const text = line(c.children);
        if (text) out.push(`**${text}**`);
      } else if (c.tag === 'pre') out.push(`\`\`\`\n${plain(c).trim()}\n\`\`\``);
      else if (c.tag === 'table') out.push(rows(c));
      else if (c.tag === 'ul' || c.tag === 'ol') {
        const items = c.children
          .flatMap((li) => (typeof li === 'string' || isSilent(li) ? [] : [item(li)]))
          .filter(Boolean);
        out.push(items.map((t, i) => `${c.tag === 'ol' ? `${i + 1}.` : '-'} ${t}`).join('\n'));
      } else out.push(...blocks(c));
    }
    flush();
    return out.filter(Boolean);
  };
  /** A description list as "- term: description". */
  const terms = (dl: Element): string => {
    const items: { term: string; text: string[] }[] = [];
    const walk = (el: Element) => {
      for (const c of el.children) {
        if (typeof c === 'string' || isSilent(c)) continue;
        if (c.tag === 'dt') items.push({ term: line(c.children), text: [] });
        else if (c.tag === 'dd') items[items.length - 1]?.text.push(blocks(c).join(' '));
        else walk(c);
      }
    };
    walk(dl);
    return items.map((i) => `- ${i.term}: ${i.text.join(' ')}`).join('\n');
  };
  const hasBlock = (el: Element): boolean =>
    el.children.some((c) => typeof c !== 'string' && (BLOCK.has(c.tag) || hasBlock(c)));
  /** A list item on one line: "first: second. Third"; a list inside it becomes "a, b, c". */
  const item = (li: Element): string => {
    const [first = '', ...rest] = blocks(li).map((block) => {
      const lines = block.split('\n');
      return lines.length > 1 || /^(-|\d+\.) /.test(block)
        ? lines.map((l) => l.replace(/^(-|\d+\.) /, '')).join(', ')
        : block.replace(/^#+ /, '');
    });
    const text = rest.reduce(
      (all, r) => (all ? `${all}${/[.!?:]$/.test(all) ? '' : '.'} ${r}` : r),
      '',
    );
    return text ? `${first.replace(/[.:]$/, '')}: ${text}` : first;
  };
  return blocks(root).join('\n\n');
}
