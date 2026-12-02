/**
 * Local saved items (no account). Stored in localStorage under `vitrine:saved`.
 * A `vitrine:saved` event on `document` lets buttons and the /saved page stay in sync.
 */
export type SavedKind = 'store' | 'section' | 'app' | 'theme';

export interface SavedItem {
  kind: SavedKind;
  id: string;
  href: string;
  name: string;
  thumb?: string | null;
  savedAt: number;
}

export const SAVED_KEY = 'vitrine:saved';
export const SAVED_EVENT = 'vitrine:saved';

const MAX = 200;

export function readSaved(): SavedItem[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(SAVED_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isItem);
  } catch {
    return [];
  }
}

export function isSaved(kind: SavedKind, id: string): boolean {
  return readSaved().some((item) => item.kind === kind && item.id === String(id));
}

export function toggleSaved(item: Omit<SavedItem, 'savedAt'>): boolean {
  const id = String(item.id);
  const current = readSaved();
  const exists = current.some((row) => row.kind === item.kind && row.id === id);
  const next = exists
    ? current.filter((row) => !(row.kind === item.kind && row.id === id))
    : [{ ...item, id, savedAt: Date.now() }, ...current].slice(0, MAX);
  try {
    localStorage.setItem(SAVED_KEY, JSON.stringify(next));
  } catch {
    /* quota or private mode — the toggle still reflects in this tab via the event */
  }
  document.dispatchEvent(new CustomEvent(SAVED_EVENT, { detail: { item, on: !exists } }));
  return !exists;
}

function isItem(value: unknown): value is SavedItem {
  if (!value || typeof value !== 'object') return false;
  const v = value as SavedItem;
  return (
    (v.kind === 'store' || v.kind === 'section' || v.kind === 'app' || v.kind === 'theme') &&
    typeof v.id === 'string' &&
    typeof v.href === 'string' &&
    typeof v.name === 'string'
  );
}
