/**
 * The page viewer (media/FullPage.astro): the section list follows the scroll and steps through
 * the page (its buttons, or the left and right arrow keys while the page is on screen), a line
 * shows how far down you are, and the full-screen view zooms and moves from section to section.
 */
const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const typing = (el: Element | null) =>
  !!el?.closest('input, textarea, select, [contenteditable], dialog');
/** Viewers on the page, so that ones a change in place took away stop listening. */
const live = new Map<HTMLElement, AbortController>();

function init(root: HTMLElement): void {
  if (live.has(root)) return;
  const stop = new AbortController();
  const { signal } = stop;
  live.set(root, stop);
  const all = <T extends HTMLElement>(sel: string) => [...root.querySelectorAll<T>(sel)];
  const one = <T extends Element = HTMLElement>(sel: string) => root.querySelector<T>(sel);

  const items = new Map(all('[data-target]').map((el) => [el.dataset.target!, el]));
  const regions = new Map(all('[data-region]').map((el) => [el.dataset.region!, el]));
  const ids = [...regions.keys()];
  const canvas = one('.fp__canvas');

  const setHover = (id: string | null) => {
    regions.forEach((el, key) => el.classList.toggle('is-hover', key === id));
    items.forEach((el, key) => el.classList.toggle('is-hover', key === id));
  };

  for (let el = root.parentElement; el && el !== document.body; el = el.parentElement)
    if (/auto|scroll/.test(getComputedStyle(el).overflowY)) root.classList.add('fp--nested');

  // ---- The fold -----------------------------------------------------------------------------
  const view = one('.fp__view');
  const unfold = () => root.classList.add('is-open');
  const linked = () => {
    const id = location.hash.replace('#section-', '');
    return location.hash.startsWith('#section-') && regions.has(id) ? id : null;
  };
  if (root.classList.contains('fp--fold') && view) {
    // Nothing worth hiding: show it all.
    if (linked() || (canvas && canvas.offsetHeight <= view.offsetHeight * 1.2)) unfold();
    one('[data-fp-unfold]')?.addEventListener('click', () => {
      unfold();
      one('.fp__item')?.focus({ preventScroll: true });
    });
    window.addEventListener('hashchange', () => linked() && unfold(), { signal });
  }

  // ---- The section list ---------------------------------------------------------------------
  const rail = one('.fp__rail');
  const list = one('.fp__list');
  const count = one('[data-fp-count]');
  const back = one<HTMLButtonElement>('[data-fp-step="-1"]');
  const forth = one<HTMLButtonElement>('[data-fp-step="1"]');
  // Keep the current item visible by scrolling only the list's own scroller. (scrollIntoView
  // would also scroll the page and cancel a smooth scroll in progress.)
  const revealInRail = (el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    if (list && list.scrollWidth > list.clientWidth + 1) {
      const box = list.getBoundingClientRect();
      list.scrollLeft += r.left - box.left - (box.width - r.width) / 2;
    } else if (list && list.scrollHeight > list.clientHeight + 1) {
      const box = list.getBoundingClientRect();
      if (r.top < box.top + 40) list.scrollTop -= box.top - r.top + 48;
      else if (r.bottom > box.bottom - 40) list.scrollTop += r.bottom - box.bottom + 48;
    }
  };
  let currentId: string | null = null;
  const setCurrent = (id: string) => {
    if (id === currentId) return;
    currentId = id;
    items.forEach((el, key) => {
      if (key === id) {
        el.setAttribute('aria-current', 'true');
        revealInRail(el);
      } else el.removeAttribute('aria-current');
    });
    const at = ids.indexOf(id);
    if (count) count.textContent = `${at + 1} of ${ids.length}`;
    // aria-disabled, not disabled: a disabled button would drop the keyboard focus.
    back?.setAttribute('aria-disabled', String(at === 0));
    forth?.setAttribute('aria-disabled', String(at === ids.length - 1));
  };

  // While a click scrolls the page, the sections it passes must not become current.
  let holdUntil = 0;
  const onLine = new Set<string>();
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const id = (entry.target as HTMLElement).dataset.region!;
        if (entry.isIntersecting) onLine.add(id);
        else onLine.delete(id);
      }
      if (performance.now() < holdUntil || (currentId && onLine.has(currentId))) return;
      // Side by side: the first of them.
      const here = ids.find((id) => onLine.has(id));
      if (here) setCurrent(here);
    },
    { rootMargin: '-40% 0px -59% 0px' },
  );
  regions.forEach((el) => observer.observe(el));
  signal.addEventListener('abort', () => observer.disconnect());
  document.addEventListener('scrollend', () => (holdUntil = 0), { signal });

  const scrollToSection = (id: string) => {
    const region = regions.get(id);
    if (!region) return;
    unfold();
    holdUntil = performance.now() + 1200;
    setCurrent(id);
    // A long way: go there at once instead of racing past everything in between.
    const far = Math.abs(region.getBoundingClientRect().top) > innerHeight * 3;
    region.scrollIntoView({
      behavior: far || reduceMotion() ? 'auto' : 'smooth',
      block: 'start',
    });
    history.replaceState(history.state, '', `#section-${id}`);
  };
  const step = (dir: number) => {
    const at = currentId ? ids.indexOf(currentId) : -1;
    const next = ids[at + dir];
    if (next) scrollToSection(next);
  };
  for (const btn of [back, forth])
    btn?.addEventListener('click', () => step(Number(btn.dataset.fpStep)));

  // How far down the page the middle of the screen is.
  if (rail && canvas) {
    let queued = false;
    const measure = () => {
      queued = false;
      const box = canvas.getBoundingClientRect();
      if (!box.height) return;
      const done = Math.min(1, Math.max(0, (innerHeight / 2 - box.top) / box.height));
      rail.style.setProperty('--fp-done', done.toFixed(4));
    };
    const queue = () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(measure);
    };
    document.addEventListener('scroll', queue, { passive: true, signal });
    queue();
  }

  items.forEach((el, id) => {
    el.addEventListener('mouseenter', () => setHover(id));
    el.addEventListener('mouseleave', () => setHover(null));
    el.addEventListener('focus', () => setHover(id));
    el.addEventListener('blur', () => setHover(null));
    el.addEventListener('click', (event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey) return;
      event.preventDefault();
      scrollToSection(id);
    });
  });
  regions.forEach((el, id) => {
    el.addEventListener('mouseenter', () => setHover(id));
    el.addEventListener('mouseleave', () => setHover(null));
  });
  // Up and down move through the list, like any menu.
  list?.addEventListener('keydown', (event) => {
    const dir = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.key];
    if (!dir || event.altKey || event.metaKey || event.ctrlKey) return;
    const els = [...items.values()];
    const i = els.indexOf(document.activeElement as HTMLElement);
    const next = els[i + dir];
    if (i < 0 || !next) return;
    event.preventDefault();
    next.focus({ preventScroll: true });
    revealInRail(next);
    scrollToSection(next.dataset.target!);
  });
  // Left and right step through the page from anywhere, while it is what is on screen.
  document.addEventListener(
    'keydown',
    (event) => {
      const dir = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
      if (!dir || !rail || !canvas || !root.offsetParent) return;
      if (event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey) return;
      if (event.shiftKey || typing(event.target as Element)) return;
      const box = canvas.getBoundingClientRect();
      if (box.top > innerHeight * 0.6 || box.bottom < innerHeight * 0.4) return;
      event.preventDefault();
      step(dir);
    },
    { signal },
  );

  // Arrived with a link to a section, after the page was changed in place.
  const start = linked();
  if (start) {
    setCurrent(start);
    holdUntil = performance.now() + 400;
    regions.get(start)?.classList.add('is-linked');
  }

  // ---- Full screen --------------------------------------------------------------------------
  const lb = one<HTMLDialogElement>('[data-fp-lb]');
  const stage = one('[data-fp-lb-stage]');
  const shot = one('[data-fp-lb-shot]');
  if (!lb || !stage || !shot) return;
  const lbRegions = new Map(all('[data-fp-lb-region]').map((el) => [el.dataset.fpLbRegion!, el]));
  const fullWidth = Number(shot.dataset.fullWidth) || 1440;
  const zoomIn = one<HTMLButtonElement>('[data-fp-zoom-in]')!;
  const zoomOut = one<HTMLButtonElement>('[data-fp-zoom-out]')!;
  const level = one('[data-fp-zoom-level]')!;
  const pick = root.querySelector('select')!;
  const others = one<HTMLAnchorElement>('[data-fp-lb-others]');
  const link = one<HTMLElement>('[data-fp-lb-link]');

  /** Width that fits the stage, and the largest one (the page's real size, or twice the fit). */
  const fitWidth = () => {
    const s = getComputedStyle(stage);
    const inner = stage.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight);
    return Math.min(inner, 1240, fullWidth);
  };
  const maxWidth = () => Math.max(fullWidth, fitWidth() * 2);
  let zoomed = false;
  /** Set the drawn width; the point at (px, py) of the stage stays where it is. */
  const setWidth = (next: number, px = stage.clientWidth / 2, py = stage.clientHeight / 2) => {
    const fit = fitWidth();
    const w = Math.min(maxWidth(), Math.max(fit, next));
    const before = shot.getBoundingClientRect();
    const box = stage.getBoundingClientRect();
    const fx = before.width ? (box.left + px - before.left) / before.width : 0.5;
    const fy = before.height ? (box.top + py - before.top) / before.height : 0;
    zoomed = w > fit + 1;
    shot.style.width = `${w}px`;
    lb.classList.toggle('is-zoomed', zoomed);
    const after = shot.getBoundingClientRect();
    stage.scrollLeft += after.left + fx * after.width - (box.left + px);
    stage.scrollTop += after.top + fy * after.height - (box.top + py);
    zoomIn.setAttribute('aria-disabled', String(w >= maxWidth() - 1));
    zoomOut.setAttribute('aria-disabled', String(!zoomed));
    level.textContent = `${Math.round((w / fullWidth) * 100)}%`;
  };
  const zoomBy = (factor: number) => setWidth(shot.getBoundingClientRect().width * factor);

  let lbId: string | null = null;
  let opened: string | null = null;
  /** The bar and the foot follow the section on screen. */
  const showLb = (id: string) => {
    if (id === lbId) return;
    lbId = id;
    const at = ids.indexOf(id);
    pick.value = id;
    lbRegions.forEach((el, key) => el.classList.toggle('is-hover', key === id));
    one('[data-fp-lb-n]')!.textContent = `${at + 1} of ${ids.length}`;
    one('[data-fp-prev]')?.setAttribute('aria-disabled', String(at === 0));
    one('[data-fp-next]')?.setAttribute('aria-disabled', String(at === ids.length - 1));
    const { regionName = '', regionOthers = '' } = regions.get(id)?.dataset ?? {};
    if (others) {
      others.hidden = !regionOthers;
      others.href = regionOthers;
      others.textContent = `${regionName} on other stores`;
    }
    const url = new URL(location.href);
    url.hash = `section-${id}`;
    if (link) link.dataset.shareUrl = url.href;
  };
  let lbHold = 0;
  const revealLb = (id: string, smooth = true) => {
    const region = lbRegions.get(id);
    if (!region) return;
    showLb(id);
    lbHold = performance.now() + (smooth ? 700 : 100);
    const top =
      region.getBoundingClientRect().top - shot.getBoundingClientRect().top + shot.offsetTop - 16;
    const far = Math.abs(top - stage.scrollTop) > stage.clientHeight * 3;
    stage.scrollTo({
      top: Math.max(0, top),
      behavior: smooth && !far && !reduceMotion() ? 'smooth' : 'auto',
    });
  };
  const go = (dir: number) => {
    const next = ids[Math.min(ids.length - 1, Math.max(0, ids.indexOf(lbId ?? '') + dir))];
    if (next && next !== lbId) revealLb(next);
  };
  // Scrolling by hand changes the section too.
  stage.addEventListener(
    'scroll',
    () => {
      const done = stage.scrollTop / Math.max(1, stage.scrollHeight - stage.clientHeight);
      lb.style.setProperty('--fp-done', done.toFixed(4));
      if (performance.now() < lbHold) return;
      const line = stage.getBoundingClientRect().top + stage.clientHeight * 0.4;
      const here = ids.filter((id) => lbRegions.get(id)!.getBoundingClientRect().top <= line).pop();
      if (here) showLb(here);
    },
    { passive: true },
  );
  const openLb = (id?: string) => {
    const target = id ?? currentId ?? ids[0];
    if (!lb.open) lb.showModal();
    opened = target ?? null;
    setWidth(0);
    if (target) revealLb(target, false);
    stage.focus({ preventScroll: true });
  };

  one('[data-fp-open]')?.addEventListener('click', () => openLb());
  one('[data-fp-close]')?.addEventListener('click', () => lb.close());
  zoomIn.addEventListener('click', () => zoomBy(1.5));
  zoomOut.addEventListener('click', () => zoomBy(1 / 1.5));
  one('[data-fp-prev]')?.addEventListener('click', () => go(-1));
  one('[data-fp-next]')?.addEventListener('click', () => go(1));
  pick.addEventListener('change', () => revealLb(pick.value));
  regions.forEach((el, id) => el.addEventListener('click', () => openLb(id)));
  canvas?.classList.add('fp__canvas--openable');
  // A click or tap on the page zooms to its real size there, and back.
  shot.addEventListener('click', (event) => {
    const box = stage.getBoundingClientRect();
    const px = event.clientX - box.left;
    const py = event.clientY - box.top;
    if (zoomed) setWidth(0, px, py);
    else setWidth(maxWidth(), px, py);
  });
  lb.addEventListener('click', (event) => {
    if (event.target === lb) lb.close();
  });
  lb.addEventListener('close', () => {
    const id = lbId;
    lbId = null;
    one<HTMLButtonElement>('[data-fp-open]')?.focus({ preventScroll: true });
    // Back on the page, at the section you ended on.
    if (id && id !== opened) {
      unfold();
      holdUntil = performance.now() + 300;
      setCurrent(id);
      regions.get(id)?.scrollIntoView({ block: 'start', behavior: 'auto' });
    }
  });
  window.addEventListener('resize', () => lb.open && !zoomed && setWidth(0), { signal });
  lb.addEventListener('keydown', (event) => {
    if (event.altKey || event.metaKey || event.ctrlKey || event.target === pick) return;
    const act: Record<string, (() => void) | undefined> = {
      ArrowRight: zoomed ? undefined : () => go(1),
      ArrowLeft: zoomed ? undefined : () => go(-1),
      '+': () => zoomBy(1.5),
      '=': () => zoomBy(1.5),
      '-': () => zoomBy(1 / 1.5),
      '0': () => setWidth(0),
    };
    const run = act[event.key];
    if (!run) return;
    event.preventDefault();
    run();
  });

  // Swipe between sections, only while the page fits (zoomed in, a swipe pans it).
  let from: { x: number; y: number } | null = null;
  stage.addEventListener(
    'touchstart',
    (event) => {
      const t = event.touches[0];
      from = event.touches.length === 1 && t ? { x: t.clientX, y: t.clientY } : null;
    },
    { passive: true },
  );
  stage.addEventListener('touchend', (event) => {
    const t = event.changedTouches[0];
    if (!from || !t || zoomed) return;
    const dx = t.clientX - from.x;
    const dy = t.clientY - from.y;
    from = null;
    if (Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? 1 : -1);
  });
}

const initAll = (scope: Document | HTMLElement) =>
  scope.querySelectorAll<HTMLElement>('[data-fullpage]').forEach(init);
initAll(document);
document.addEventListener('swap:done', (event) => {
  live.forEach((stop, root) => {
    if (root.isConnected) return;
    stop.abort();
    live.delete(root);
  });
  initAll(event.target as HTMLElement);
});
