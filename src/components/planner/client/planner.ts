/**
 * Keeps the plan live: every tick, swap, plan and theme updates the row, the total and the address
 * at once. The server renders the same state from the same address (../plan.ts does the sums for
 * both), so this only ever changes what the visitor touched.
 */
import {
  appsWord,
  dollars,
  leftOut,
  listed,
  money,
  planHref,
  planText,
  stepAt,
  stepLabel,
  totals,
  type Step,
  type TextLine,
} from '../plan';

const LAST = 'vitrine:plan';
const form = document.querySelector<HTMLFormElement>('form[data-planner]');
if (form) setup(form);

interface App {
  slug: string;
  name: string;
  href: string;
  about: string;
  install: boolean;
  steps: Step[];
}

function setup(form: HTMLFormElement) {
  // Typed loosely on purpose: the Workers types redefine parts of Element.
  const $ = <T = HTMLElement>(sel: string, root: Element = form) =>
    root.querySelector(sel) as T | null;
  const $$ = <T = HTMLElement>(sel: string, root: Element = form) =>
    [...root.querySelectorAll(sel)] as T[];
  const rows = $$('[data-job]');
  const themeSelect = $<HTMLSelectElement>('select[name="theme"]')!;
  const start = location.search;

  // ---- Reading the form --------------------------------------------------------------------
  const cache = new WeakMap<Element, App>();
  const appOf = (radio: HTMLInputElement): App => {
    let app = cache.get(radio);
    if (!app) {
      const raw = JSON.parse(radio.dataset.app!) as Omit<App, 'slug' | 'steps'> & {
        steps: [string, number, string | null][];
      };
      app = {
        ...raw,
        slug: radio.value,
        steps: raw.steps.map(([name, cents, limit]) => ({ name, cents, limit })),
      };
      cache.set(radio, app);
    }
    return app;
  };
  const radios = (row: HTMLElement) => $$<HTMLInputElement>('input[type="radio"]', row);
  const radioOn = (row: HTMLElement) => radios(row).find((r) => r.checked);
  const tick = (row: HTMLElement) => $<HTMLInputElement>('input[name="on"]', row)!;
  const planSelect = (row: HTMLElement) => $<HTMLSelectElement>('[data-plan] select', row)!;
  /** A row's app. The only app of a job has no radio to read; those jobs always offer two. */
  const lineOf = (row: HTMLElement): (TextLine & { slug: string }) | null => {
    const radio = radioOn(row);
    if (!radio) return null;
    const app = appOf(radio);
    const step = stepAt(app, Number(planSelect(row).value));
    return { ...app, cents: step?.cents ?? null, job: row.dataset.title! };
  };
  const lines = () => rows.filter((r) => tick(r).checked).flatMap((r) => lineOf(r) ?? []);
  const theme = () => {
    const o = themeSelect.selectedOptions[0];
    return o?.value
      ? {
          slug: o.value,
          name: o.dataset.name!,
          href: o.dataset.href!,
          cents: Number(o.dataset.cents),
        }
      : null;
  };
  const address = () =>
    planHref({
      industry: form.dataset.for ?? null,
      apps: lines().map((l) => ({
        slug: l.slug,
        cents: l.cents === (l.steps[0]?.cents ?? null) ? null : l.cents,
      })),
      theme: theme()?.slug,
    });

  // ---- Writing a row -----------------------------------------------------------------------
  function showStep(row: HTMLElement) {
    const app = appOf(radioOn(row)!);
    const step = stepAt(app, Number(planSelect(row).value));
    const sum = $('[data-sum]', row)!;
    sum.textContent = step
      ? money(step.cents)
      : app.install
        ? 'Free to install'
        : 'Price not listed';
    sum.classList.toggle('job__sum--none', !step);
    $('[data-limit]', row)!.textContent = step?.limit ?? '';
  }
  function showApp(row: HTMLElement) {
    const radio = radioOn(row)!;
    const app = appOf(radio);
    const name = $<HTMLAnchorElement>('[data-name]', row)!;
    name.textContent = app.name;
    name.href = app.href;
    $('[data-about]', row)!.textContent = app.about;
    const stores = $<HTMLAnchorElement>('[data-stores]', row)!;
    stores.textContent = `Stores that run ${app.name}`;
    stores.href = stores.href.replace(/app=[^&]+/, `app=${app.slug}`);
    const icon = $('.app-icon', radio.parentElement!)!.cloneNode(true) as HTMLElement;
    icon.style.setProperty('--s', '36px');
    icon.style.setProperty('--r', '9px');
    $('[data-icon]', row)!.replaceChildren(icon);
    planSelect(row).replaceChildren(
      ...app.steps.map((s) => new Option(stepLabel(s), String(s.cents))),
    );
    $('[data-plan]', row)!.hidden = app.steps.length < 2;
    $('[data-others]', row)!.textContent = ` for ${listed(
      radios(row)
        .filter((r) => r !== radio)
        .map((r) => appOf(r).name),
      'or',
    )}`;
    showStep(row);
  }

  // ---- The two ways to fill every ticked job ---------------------------------------------------
  const cheapest = (row: HTMLElement) =>
    radios(row).reduce((best, r) => {
      const at = (x: HTMLInputElement) => appOf(x).steps[0]?.cents ?? Infinity;
      return at(r) < at(best) ? r : best;
    });
  const target = (row: HTMLElement, to: string) => (to === 'low' ? cheapest(row) : radios(row)[0]!);

  // ---- The total ---------------------------------------------------------------------------
  const swing = () => {
    for (const t of $$('[data-ticket]')) {
      t.classList.remove('is-swinging');
      void t.offsetWidth;
      t.classList.add('is-swinging');
    }
  };
  let spoken = 0;
  function update({ quiet = false } = {}) {
    const chosen = theme();
    const now = lines();
    const t = totals(now, chosen?.cents ?? 0);
    const text: Record<string, string> = {
      monthly: dollars(t.monthly),
      grown: dollars(t.grown),
      year: dollars(t.year),
      apps: appsWord(t.apps),
    };
    const before = $('[data-t="monthly"]')!.textContent;
    for (const el of $$('[data-t]')) el.textContent = text[el.dataset.t!]!;
    for (const el of $$('[data-grown]')) el.hidden = t.grown <= t.monthly;
    $('[data-with-theme]')!.hidden = !chosen?.cents;
    $('[data-left]')!.textContent = leftOut(t);
    const ticked = rows.filter((r) => tick(r).checked);
    for (const b of $$<HTMLButtonElement>('button[name="start"]')) {
      const want = ticked.map((r) => target(r, b.value));
      const sum = want.reduce((n, r) => n + (appOf(r).steps[0]?.cents ?? 0), 0);
      $('span', b)!.textContent = dollars(sum);
      const same = ticked.every(
        (r, i) =>
          radioOn(r) === want[i] &&
          (lineOf(r)!.cents ?? 0) === (appOf(want[i]!).steps[0]?.cents ?? 0),
      );
      b.setAttribute('aria-pressed', String(ticked.length > 0 && same));
    }
    if (quiet) return;
    if (before !== text.monthly) swing();
    const href = address();
    history.replaceState(history.state, '', href);
    $('[data-reset]')!.hidden = false;
    try {
      localStorage.setItem(LAST, JSON.stringify({ href, sum: text.monthly, apps: text.apps }));
    } catch {
      /* Storage is blocked: the address still holds the plan. */
    }
    clearTimeout(spoken);
    spoken = window.setTimeout(() => {
      $('[data-live]')!.textContent = `${text.monthly} a month for ${text.apps}`;
    }, 600);
  }

  form.addEventListener('change', (event) => {
    const el = event.target as HTMLInputElement | HTMLSelectElement;
    const row = el.closest<HTMLElement>('[data-job]');
    if (row && el.name.startsWith('app:')) showApp(row);
    else if (row && el.name.startsWith('plan:')) showStep(row);
    update();
  });
  form.addEventListener('submit', (event) => event.preventDefault());
  form.addEventListener('click', (event) => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button');
    if (button?.name === 'start') {
      for (const row of rows.filter((r) => tick(r).checked)) {
        target(row, button.value).checked = true;
        showApp(row);
      }
      update();
    } else if (button?.dataset.copy) void copy(button);
  });

  // ---- Taking the plan along ----------------------------------------------------------------
  async function write(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      /* No permission or an insecure page: the old way. */
    }
    const area = document.createElement('textarea');
    area.value = text;
    area.style.cssText = 'position:fixed;left:-9999px;top:0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  }
  async function copy(button: HTMLButtonElement) {
    const href = address();
    const text =
      button.dataset.copy === 'text'
        ? planText({
            title: form.dataset.title!,
            lines: lines(),
            theme: theme(),
            origin: location.origin,
            href,
          })
        : location.origin + href;
    const ok = await write(text);
    const label = $('.btn__label', button) ?? button;
    button.dataset.label ??= label.textContent!.trim();
    label.textContent = ok ? 'Copied' : 'Copy failed';
    window.setTimeout(() => (label.textContent = button.dataset.label!), 1800);
  }

  // ---- Coming back --------------------------------------------------------------------------
  // The browser may restore ticks and choices of its own after "back": show what the form says.
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) update({ quiet: true });
  });
  if (!start) {
    try {
      const last = JSON.parse(localStorage.getItem(LAST) ?? 'null') as {
        href: string;
        sum: string;
        apps: string;
      } | null;
      const line = $('[data-last]')!;
      if (last?.href.startsWith(`${location.pathname}?`)) {
        const link = document.createElement('a');
        link.href = last.href;
        link.className = 'link';
        link.textContent = 'Open it';
        line.textContent = `Your last plan: ${last.apps}, ${last.sum} a month. `;
        line.appendChild(link);
        line.hidden = false;
      }
    } catch {
      /* No last plan to offer. */
    }
  }
}
