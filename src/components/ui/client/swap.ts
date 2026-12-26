/**
 * Filters, tabs and pages that change in place. Mark a part of a page as a region:
 *
 *   <div data-swap="stores"> …links and GET forms that lead to the same path… </div>
 *
 * A link (or a GET form) inside it that opens the same page with other parameters is fetched, and
 * only the region is replaced by the one in the answer. The address, the title and the back button
 * keep working, and without JavaScript every link is a plain link. Resting on a link fetches it
 * early, so most changes are instant.
 *
 *   data-swap-top     where to bring the visitor when that part has scrolled out above the screen
 *                     (a selector inside the region; default: the region itself)
 *   data-swap-for     on a link outside the region: change that region, then go to the link's #hash
 *   data-swap-off     on a link inside it: a normal page load
 *
 * After a change the region carries `data-swapped` and fires `swap:done`, so scripts can set up what is new in it. The rows
 * that scroll sideways keep their place, and the focus stays on the same control.
 */
const cache = new Map<string, { at: number; page: Promise<string> }>();
const FRESH_MS = 60_000;

const bare = (href: string) => href.split('#')[0]!;
const region = (name: string) =>
  document.querySelector<HTMLElement>(`[data-swap="${CSS.escape(name)}"]`);
const plain = (event: MouseEvent) =>
  event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

function get(href: string): Promise<string> {
  const key = bare(href);
  const known = cache.get(key);
  if (known && Date.now() - known.at < FRESH_MS) return known.page;
  const page = fetch(key, { headers: { Accept: 'text/html' } }).then((res) => {
    // Another address, or an error: let the browser show it.
    if (!res.ok || new URL(res.url).pathname !== new URL(key).pathname)
      throw new Error(String(res.status));
    return res.text();
  });
  page.catch(() => cache.delete(key));
  cache.set(key, { at: Date.now(), page });
  if (cache.size > 24) cache.delete(cache.keys().next().value!);
  return page;
}

/** What tells one control from the others, before and after: its id, name or words. */
const nameOf = (el: Element) =>
  el.id ||
  el.getAttribute('name') ||
  `${el.tagName}|${el.closest('[role="group"], nav, dialog, form')?.getAttribute('aria-label') ?? ''}|${el.textContent?.trim() ?? ''}`;

let shown = bare(location.href);
let turn = 0;
/** The region that changed last: going back to the first address carries no state. */
let last = '';

async function swap(root: HTMLElement, href: string, how: 'push' | 'back') {
  const name = root.dataset.swap!;
  const mine = ++turn;
  root.setAttribute('aria-busy', 'true');
  try {
    const doc = new DOMParser().parseFromString(await get(href), 'text/html');
    if (mine !== turn) return;
    const next = doc.querySelector<HTMLElement>(`[data-swap="${CSS.escape(name)}"]`);
    if (!next) throw new Error('no region');

    const active = root.contains(document.activeElement) ? document.activeElement : null;
    const focusName = active && nameOf(active);
    const typed = active instanceof HTMLInputElement ? active : null;
    const caret = typed?.selectionStart ?? null;
    const rows = [...root.querySelectorAll<HTMLElement>('[data-swap-keep]')].map(
      (el) => [el.dataset.swapKeep!, el.scrollLeft] as const,
    );

    for (const attr of [...root.attributes])
      if (!['aria-busy', 'data-swapped'].includes(attr.name) && !next.hasAttribute(attr.name))
        root.removeAttribute(attr.name);
    for (const attr of [...next.attributes]) root.setAttribute(attr.name, attr.value);
    root.replaceChildren(...[...next.childNodes].map((n) => document.importNode(n, true)));
    root.setAttribute('data-swapped', '');

    if (how === 'push') history.pushState({ swap: name }, '', href);
    shown = bare(location.href);
    last = name;
    document.title = doc.title;
    const robots = 'meta[name="robots"]';
    const rule = doc.querySelector(robots)?.getAttribute('content');
    if (rule) document.querySelector(robots)?.setAttribute('content', rule);

    for (const [key, left] of rows) {
      const row = root.querySelector<HTMLElement>(`[data-swap-keep="${CSS.escape(key)}"]`);
      if (row) row.scrollLeft = left;
    }
    if (focusName) {
      const same = [
        ...root.querySelectorAll<HTMLElement>('a[href], button, input, select, summary'),
      ].find((el) => nameOf(el) === focusName);
      // A choice from a menu that has closed again: its button.
      const menu = same?.closest('details:not([open])')?.querySelector('summary');
      (menu ?? same)?.focus({ preventScroll: true });
      if (same instanceof HTMLInputElement && typed && caret !== null) {
        same.value = typed.value;
        same.setSelectionRange(caret, caret);
      }
    }
    root.dispatchEvent(new CustomEvent('swap:done', { bubbles: true, detail: { name, href } }));

    const hash = href.includes('#') ? href.slice(href.indexOf('#') + 1) : '';
    const target = hash ? document.getElementById(hash) : null;
    const top = root.dataset.swapTop;
    const goal = target ?? (top ? root.querySelector<HTMLElement>(top) : root);
    if (how === 'push' && goal) {
      const line = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
      const at = goal.getBoundingClientRect().top;
      // A named part is brought up unless it already is; the region only when its start is above.
      const seen =
        goal === target && goal !== root
          ? at >= line - 1 && at < innerHeight * 0.6
          : at >= line - 1;
      if (!seen) goal.scrollIntoView({ block: 'start', behavior: 'auto' });
    }
  } catch {
    if (mine === turn) location.assign(href);
  } finally {
    if (mine === turn) root.removeAttribute('aria-busy');
  }
}

/** The region a link changes, or null when it is a link like any other. */
function regionOf(link: HTMLAnchorElement): HTMLElement | null {
  if (link.target || link.hasAttribute('download') || link.closest('[data-swap-off]')) return null;
  if (link.origin !== location.origin || link.pathname !== location.pathname) return null;
  // Only a move within the page.
  if (link.hash && bare(link.href) === shown) return null;
  const name = link.dataset.swapFor;
  return name ? region(name) : link.closest<HTMLElement>('[data-swap]');
}

document.addEventListener('click', (event) => {
  if (event.defaultPrevented || !plain(event)) return;
  const link = (event.target as Element).closest?.<HTMLAnchorElement>('a[href]');
  const root = link && regionOf(link);
  if (!root) return;
  event.preventDefault();
  // Show the choice at once where one of a row is chosen.
  if (link.hasAttribute('data-value') || link.closest('.tabs, .fbar__pills')) {
    link.parentElement?.querySelectorAll('[aria-current]').forEach((el) => {
      if (el !== link) el.removeAttribute('aria-current');
    });
    link.setAttribute('aria-current', link.closest('.tabs') ? 'page' : 'true');
  }
  void swap(root, link.href, 'push');
});

document.addEventListener('submit', (event) => {
  const form = event.target as HTMLFormElement;
  const root = form.closest<HTMLElement>('[data-swap]');
  if (event.defaultPrevented || !root || form.method !== 'get' || form.closest('[data-swap-off]'))
    return;
  const url = new URL(form.action);
  if (url.origin !== location.origin || url.pathname !== location.pathname) return;
  event.preventDefault();
  const params = new URLSearchParams();
  for (const [key, value] of new FormData(form))
    if (typeof value === 'string' && value.trim()) params.set(key, value.trim());
  url.search = params.toString();
  void swap(root, url.href, 'push');
});

// Another part of the page asks for a change (the phone filter sheet, when it closes).
document.addEventListener('browse:go', (event) => {
  const root = (event.target as Element).closest<HTMLElement>('[data-swap]');
  const href = (event as CustomEvent<string>).detail;
  // Another page (a section type chosen in the sheet) is loaded as a page.
  if (!root || new URL(href, location.href).pathname !== location.pathname) return;
  event.preventDefault();
  void swap(root, href, 'push');
});

window.addEventListener('popstate', (event) => {
  const state = event.state as { swap?: string } | null;
  // Same page, or an address another script put there (the sections viewer).
  if (bare(location.href) === shown || (state && !state.swap)) return;
  const root = region(state?.swap ?? last);
  if (root && new URL(shown).pathname === location.pathname) void swap(root, location.href, 'back');
  else location.reload();
});

// Fetch what is about to be asked for.
let rest = 0;
document.addEventListener('pointerover', (event) => {
  clearTimeout(rest);
  if (event.pointerType !== 'mouse') return;
  const link = (event.target as Element).closest?.<HTMLAnchorElement>('a[href]');
  if (!link || !regionOf(link) || bare(link.href) === shown) return;
  rest = window.setTimeout(() => void get(link.href).catch(() => {}), 90);
});
document.addEventListener(
  'touchstart',
  (event) => {
    const link = (event.target as Element).closest?.<HTMLAnchorElement>('a[href]');
    if (link && regionOf(link) && bare(link.href) !== shown) void get(link.href).catch(() => {});
  },
  { passive: true },
);

export {};
