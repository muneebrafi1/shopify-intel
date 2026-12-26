/**
 * Writes markdown. Text that comes from data (store, app and theme names, listing copy) goes in as
 * plain strings and is escaped; only the templates in this folder write markup. The `mark` tag keeps
 * the two apart: mark`${name} runs ${link(...)}` escapes the name and keeps the link.
 */
export class Md {
  readonly text: string;
  constructor(text: string) {
    this.text = text;
  }
  toString(): string {
    return this.text;
  }
}
export type Inline = string | number | Md | null | undefined | false;

/** Markup written by us (a teardown's own text). Never pass data from a store or a listing. */
export const raw = (text: string): Md => new Md(text);

/** One line, plain hyphens, no invisible characters: "Global‑e" is found when asked as "Global-e". */
const oneLine = (value: string): string =>
  value
    .replace(/[\u00ad\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g, '')
    .replace(/[\u2010\u2011]/g, '-')
    .replace(/\s+/g, ' ');

/** For text in the middle of a line. */
export const escapeInline = (value: string): string =>
  oneLine(value)
    .replace(/[\\`*[\]<|~]/g, '\\$&')
    // An underscore inside a word is only a letter.
    .replace(/(?<![\p{L}\p{N}])_|_(?![\p{L}\p{N}])/gu, '\\_')
    .replace(/&(?=#?\w+;)/g, '\\&');

/** What would open a heading, a quote, a list or a rule when the line begins with it. */
export const escapeStart = (line: string): string =>
  line
    .replace(/^(?:>|#{1,6}(?=\s|$)|[-+](?=[\s-]|$)|=+$)/, '\\$&')
    .replace(/^(\d{1,9})([.)])(?=\s|$)/, '$1\\$2');

export const escapeText = (value: string): string => escapeStart(escapeInline(value));

function inline(value: Inline): string {
  if (value === null || value === undefined || value === false) return '';
  if (value instanceof Md) return value.text;
  return typeof value === 'number' ? value.toLocaleString('en-US') : escapeText(value);
}

export function mark(parts: TemplateStringsArray, ...values: Inline[]): Md {
  return new Md(parts.reduce((out, part, i) => out + inline(values[i - 1]) + part));
}

/** An absolute http(s) address that cannot close the brackets around it, or null. */
export function absolute(href: string, origin: string): string | null {
  try {
    const url = new URL(href, origin);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    return url.href.replace(/[()<>\s]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  } catch {
    return null;
  }
}

/** A linker for one origin. Without a usable address it leaves the plain label. */
export const linker =
  (origin: string) =>
  (label: string, href: string | null | undefined): Md => {
    const url = href ? absolute(href, origin) : null;
    return url ? new Md(`[${escapeText(label.trim())}](${url})`) : new Md(escapeText(label));
  };
export type Link = ReturnType<typeof linker>;
/** The address itself, for "cite this page": easier to copy than a link around it. */
export const address = (href: string, origin: string): Md => new Md(absolute(href, origin) ?? '');

export const joinMd = (items: readonly Inline[], separator = ', '): Md =>
  new Md(items.map(inline).filter(Boolean).join(separator));

/** "a, b and c", like joinList for plain text. */
export const andMd = (items: readonly Inline[]): Md => {
  const all = items.map(inline).filter(Boolean);
  return new Md(
    all.length < 2 ? (all[0] ?? '') : `${all.slice(0, -1).join(', ')} and ${all[all.length - 1]}`,
  );
};

/** Null when there is nothing to list, so the block above it can leave itself out. */
export function list(items: readonly Inline[], { ordered = false } = {}): Md | null {
  const lines = items.map(inline).filter(Boolean);
  if (lines.length === 0) return null;
  return new Md(lines.map((line, i) => `${ordered ? `${i + 1}.` : '-'} ${line}`).join('\n'));
}

/** A table without the columns that are empty in every row; null without rows. */
export function table(head: readonly string[], rows: readonly (readonly Inline[])[]): Md | null {
  if (rows.length === 0) return null;
  const cells = rows.map((row) => head.map((_, i) => inline(row[i]).replace(/\n+/g, ' ').trim()));
  const used = head.flatMap((_, i) => (cells.some((row) => row[i]) ? [i] : []));
  const line = (row: readonly string[]) => `| ${used.map((i) => row[i]).join(' | ')} |`;
  return new Md(
    [line(head.map(escapeText)), `|${used.map(() => ' --- |').join('')}`, ...cells.map(line)].join(
      '\n',
    ),
  );
}

/** Blocks with an empty line between them; empty ones are left out. */
export const blocks = (items: readonly Inline[]): Md =>
  new Md(items.map(inline).filter(Boolean).join('\n\n'));

/** A heading and what is under it, or nothing when there is nothing under it. */
export function section(title: string, ...content: Inline[]): Md | null {
  const body = blocks(content).text;
  return body ? new Md(`## ${escapeText(title)}\n\n${body}`) : null;
}
