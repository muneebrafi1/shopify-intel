/**
 * "Show 60 more": the next stores are added under the ones on the page, as cards or as rows. The
 * next page is fetched as soon as its button comes near, so the click only has to show it. The
 * link still works on its own.
 */
const MORE = 'a[data-grid-more], a[data-load-more]';
const pages = new Map<string, Promise<Document>>();

function get(href: string): Promise<Document> {
  let page = pages.get(href);
  if (!page) {
    page = fetch(href, { headers: { Accept: 'text/html' } }).then(async (res) => {
      if (!res.ok) throw new Error(String(res.status));
      return new DOMParser().parseFromString(await res.text(), 'text/html');
    });
    page.catch(() => pages.delete(href));
    pages.set(href, page);
  }
  return page;
}

const near = new IntersectionObserver(
  (entries) => {
    for (const { isIntersecting, target } of entries) {
      if (!isIntersecting) continue;
      near.unobserve(target);
      void get((target as HTMLAnchorElement).href).catch(() => {});
    }
  },
  { rootMargin: '900px 0px' },
);
const watch = (scope: Document | HTMLElement) =>
  scope.querySelectorAll(MORE).forEach((el) => near.observe(el));
watch(document);
document.addEventListener('swap:done', (event) => watch(event.target as HTMLElement));

/** Cards: append them, count them, take over the next button. Returns the first new one. */
function addCards(root: HTMLElement, doc: Document, link: HTMLAnchorElement): Element {
  const list = root.querySelector('[data-store-grid-list]');
  const cards = [...doc.querySelectorAll('[data-store-grid-list] > *')];
  if (!list || cards.length === 0) throw new Error('no stores');
  const added = cards.map((card) => document.importNode(card, true));
  for (const card of added) list.appendChild(card);
  const shown = root.querySelector('[data-grid-shown]');
  if (shown) shown.textContent = list.children.length.toLocaleString('en-US');
  const next = doc.querySelector('a[data-grid-more]');
  if (next) link.replaceWith(document.importNode(next, true));
  else link.remove();
  return added[0]!;
}

/** Rows: the same for the table, with the running range ("1 to 120"). */
function addRows(root: HTMLElement, doc: Document): Element {
  const body = root.querySelector('tbody');
  const rows = [...doc.querySelectorAll('[data-store-index] tbody > tr')];
  if (!body || rows.length === 0) throw new Error('no rows');
  const added = rows.map((row) => document.importNode(row, true));
  for (const row of added) body.appendChild(row);
  const foot = root.querySelector('[data-store-index-foot]');
  const next = doc.querySelector('[data-store-index-foot]');
  if (foot && next) {
    const start = foot.querySelector('[data-range]')?.textContent?.split(' to ')[0] ?? '1';
    const fresh = document.importNode(next, true);
    const range = fresh.querySelector('[data-range]');
    if (range)
      range.textContent = `${start.trim()} to ${range.textContent?.split(' to ')[1]?.trim() ?? ''}`;
    fresh.querySelector('.sindex__first')?.remove();
    foot.replaceWith(fresh);
  }
  return added[0]!;
}

document.addEventListener(
  'click',
  (event) => {
    const link = (event.target as Element).closest<HTMLAnchorElement>(MORE);
    if (!link || event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
    const root = link.closest<HTMLElement>('[data-store-grid], [data-store-index]');
    if (!root) return;
    event.preventDefault();
    link.setAttribute('aria-busy', 'true');
    get(link.href)
      .then((doc) => {
        const first = link.matches('[data-grid-more]')
          ? addCards(root, doc, link)
          : addRows(root, doc);
        watch(root);
        // Keyboard and screen reader users continue at the first new store.
        first.querySelector<HTMLElement>('a')?.focus({ preventScroll: true });
      })
      .catch(() => location.assign(link.href));
  },
  true,
);

// A long list on a phone starts short: this shows the rest of what is already in the page.
document.addEventListener('click', (event) => {
  const root = (event.target as Element)
    .closest('[data-grid-open]')
    ?.closest<HTMLElement>('[data-store-grid]');
  if (!root) return;
  root.toggleAttribute('data-open', true);
  root.querySelector<HTMLElement>('.sgrid__late a')?.focus({ preventScroll: true });
});

export {};
