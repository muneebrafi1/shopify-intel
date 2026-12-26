/**
 * Things saved in this browser (no account). Stored in localStorage under `vitrine:saved`.
 * A `vitrine:saved` event on `document` keeps buttons, the header and /saved in step.
 */
export type SavedKind = 'store' | 'section' | 'app' | 'theme';

export interface SavedItem {
  kind: SavedKind;
  /** Section id, store domain, app slug or theme slug. */
  id: string;
  href: string;
  name: string;
  thumb?: string | null;
  /** What it is within its kind, e.g. the section type ("Hero"). */
  group?: string | null;
  savedAt: number;
}

export const SAVED_KEY = 'vitrine:saved';
export const SAVED_EVENT = 'vitrine:saved';

const MAX = 200;
const KINDS: readonly string[] = ['store', 'section', 'app', 'theme'];

/** Set when storage is blocked (private mode): the list then lasts as long as the page. */
let memory: SavedItem[] | null = null;

export function readSaved(): SavedItem[] {
  if (memory) return memory;
  try {
    const parsed = JSON.parse(localStorage.getItem(SAVED_KEY) ?? '[]') as unknown;
    return Array.isArray(parsed) ? parsed.filter(isItem) : [];
  } catch {
    return [];
  }
}

export function isSaved(kind: SavedKind, id: string): boolean {
  return readSaved().some((item) => item.kind === kind && item.id === String(id));
}

function write(next: SavedItem[], detail: Record<string, unknown> = {}): void {
  const list = next.slice(0, MAX);
  try {
    localStorage.setItem(SAVED_KEY, JSON.stringify(list));
    memory = null;
  } catch {
    memory = list;
  }
  document.dispatchEvent(new CustomEvent(SAVED_EVENT, { detail }));
}

/** Saves the item, or removes it when it is already saved. Returns whether it is saved now. */
export function toggleSaved(item: Omit<SavedItem, 'savedAt'>): boolean {
  const id = String(item.id);
  const current = readSaved();
  const on = !current.some((row) => row.kind === item.kind && row.id === id);
  const next = on
    ? [{ ...item, id, savedAt: Date.now() }, ...current]
    : current.filter((row) => !(row.kind === item.kind && row.id === id));
  write(next, { item, saved: on });
  return on;
}

/** Adds many at once (a shared list). Returns how many were new. */
export function addSaved(items: Array<Omit<SavedItem, 'savedAt'>>): number {
  const current = readSaved();
  const has = new Set(current.map((i) => `${i.kind}:${i.id}`));
  const fresh = items.filter((i) => !has.has(`${i.kind}:${i.id}`));
  if (fresh.length) write([...fresh.map((i) => ({ ...i, savedAt: Date.now() })), ...current]);
  return fresh.length;
}

/** Puts back an earlier list (undo). */
export const restoreSaved = (items: SavedItem[]): void => write(items);

function isItem(value: unknown): value is SavedItem {
  if (!value || typeof value !== 'object') return false;
  const v = value as SavedItem;
  return (
    KINDS.includes(v.kind) &&
    typeof v.id === 'string' &&
    typeof v.name === 'string' &&
    typeof v.href === 'string' &&
    /^\/(?!\/)/.test(v.href)
  );
}

let toast: HTMLElement | null = null;
let hideTimer = 0;

/**
 * A short message at the bottom of the screen with one action. `near` is the control that was
 * used: inside a modal dialog the message has to live in that dialog to be reachable.
 */
export function notify(
  text: string,
  action: { label: string; href?: string; run?: () => void } | null,
  near?: Element | null,
): void {
  toast?.remove();
  clearTimeout(hideTimer);
  const el = document.createElement('div');
  el.className = 'save-toast';
  el.setAttribute('role', 'status');
  const words = document.createElement('span');
  words.textContent = text;
  el.appendChild(words);
  if (action) {
    const link = document.createElement(action.href ? 'a' : 'button');
    if (action.href) (link as HTMLAnchorElement).href = action.href;
    link.textContent = action.label;
    link.addEventListener('click', () => {
      action.run?.();
      el.remove();
    });
    el.appendChild(link);
  }
  (near?.closest('dialog[open]') ?? document.body).appendChild(el);
  toast = el;
  const hide = () => (hideTimer = window.setTimeout(() => el.remove(), 4200));
  el.addEventListener('pointerenter', () => clearTimeout(hideTimer));
  el.addEventListener('focusin', () => clearTimeout(hideTimer));
  el.addEventListener('pointerleave', hide);
  el.addEventListener('focusout', hide);
  hide();
}
