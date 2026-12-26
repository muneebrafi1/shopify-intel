/**
 * Pick two or three themes on /themes and see them next to each other. Two themes with their own
 * comparison page go there; any others open a small table made from what the page already knows.
 */
import type { TrayData, TrayTheme } from '../compare-data';

const MAX = 3;
const tray = document.querySelector<HTMLElement>('[data-tray]');
const source = document.querySelector('[data-tray-data]');
if (tray && source) {
  const data = JSON.parse(source.textContent!) as TrayData;
  const bySlug = new Map(data.themes.map((t) => [t.slug, t]));
  const names = tray.querySelector<HTMLElement>('[data-tray-names]')!;
  const go = tray.querySelector<HTMLButtonElement>('[data-tray-go]')!;
  const dialog = document.querySelector<HTMLDialogElement>('[data-tray-dialog]')!;
  const table = dialog.querySelector<HTMLTableElement>('table')!;
  const links = dialog.querySelector<HTMLElement>('[data-tray-links]')!;
  let picked: string[] = [];

  const pageFor = (a: string, b: string) => data.pairs[[a, b].sort().join('|')];
  const boxes = () => document.querySelectorAll<HTMLInputElement>('[data-tray-pick]');
  const list = (xs: string[]) =>
    xs.length < 2 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`;

  const show = () => {
    boxes().forEach((box) => {
      box.checked = picked.includes(box.value);
      // Room for no more: say so by turning the others off.
      box.disabled = !box.checked && picked.length >= MAX;
    });
    const themes = picked.map((s) => bySlug.get(s)!);
    tray.toggleAttribute('data-on', picked.length > 0);
    tray.inert = picked.length === 0;
    names.textContent =
      picked.length === 1
        ? `${themes[0]!.name}. Pick another one to compare it with.`
        : list(themes.map((t) => t.name));
    go.disabled = picked.length < 2;
    go.textContent = picked.length < 2 ? 'Compare' : `Compare ${picked.length}`;
  };

  const el = <K extends keyof HTMLElementTagNameMap>(
    tag: K,
    text = '',
    attrs: Record<string, string> = {},
  ) => {
    const node = document.createElement(tag);
    node.textContent = text;
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    return node;
  };
  const open = (themes: TrayTheme[]) => {
    const head = el('tr');
    head.appendChild(el('td'));
    for (const t of themes) {
      const th = el('th', '', { scope: 'col' });
      th.appendChild(el('a', t.name, { href: `/themes/${t.slug}`, class: 'link' }));
      head.appendChild(th);
    }
    const row = (label: string, value: (t: TrayTheme) => string) => {
      const values = themes.map(value);
      const tr = el('tr');
      // Where they differ is what one looks for.
      if (new Set(values).size > 1) tr.className = 'is-different';
      for (const cell of [el('th', label, { scope: 'row' }), ...values.map((v) => el('td', v))])
        tr.appendChild(cell);
      return tr;
    };
    table.tHead!.replaceChildren(head);
    table.tBodies[0]!.replaceChildren(
      row('Price', (t) => t.price),
      row('Stores on it', (t) => String(t.stores)),
      row('Picked most by', (t) => t.who),
      row('Theme Store reviews', (t) => t.reviews),
      row('Features built in', (t) => String(t.features)),
      ...data.needs.map((label, i) => row(label, (t) => (t.has[i] === '1' ? 'Yes' : 'No'))),
    );
    links.replaceChildren(
      ...themes.flatMap((a, i) =>
        themes.slice(i + 1).flatMap((b) => {
          const href = pageFor(a.slug, b.slug);
          return href ? [el('a', `${a.name} or ${b.name}, in full`, { href, class: 'link' })] : [];
        }),
      ),
    );
    dialog.showModal();
  };

  document.addEventListener('change', (event) => {
    const box = event.target as HTMLInputElement;
    if (!box.matches('[data-tray-pick]')) return;
    picked = box.checked ? [...picked, box.value] : picked.filter((s) => s !== box.value);
    show();
  });
  go.addEventListener('click', () => {
    const page = picked.length === 2 ? pageFor(picked[0]!, picked[1]!) : undefined;
    if (page) location.assign(page);
    else open(picked.map((s) => bySlug.get(s)!));
  });
  tray.querySelector('[data-tray-clear]')!.addEventListener('click', () => {
    picked = [];
    show();
  });
  dialog.addEventListener('click', (event) => {
    const target = event.target as Element;
    if (target === dialog || target.closest('[data-tray-close]')) dialog.close();
  });
  // Filters changed in place, or the page came back from the history: the choice stays.
  document.addEventListener('swap:done', show);
  window.addEventListener('pageshow', () => {
    picked = [...boxes()].filter((b) => b.checked).map((b) => b.value);
    show();
  });
  show();
}
