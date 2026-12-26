/** Script of SectionLightbox.astro: see there for what it does. */
export {};

const dialog = document.querySelector<HTMLDialogElement>('[data-lb]');
if (dialog) start(dialog);

function start(dialog: HTMLDialogElement) {
  const $ = <T extends HTMLElement>(sel: string) => dialog.querySelector<T>(sel)!;
  const $$ = <T extends HTMLElement>(sel: string) => [...dialog.querySelectorAll<T>(sel)];
  const body = $('[data-lb-body]');
  const pos = $('[data-lb-pos]');
  const totalEl = $('[data-lb-total]');
  const pageLink = $<HTMLAnchorElement>('[data-lb-page]');
  const live = $('[data-lb-live]');
  const strip = $('[data-lb-strip]');
  const prevBtns = $$<HTMLButtonElement>('[data-lb-prev]');
  const nextBtns = $$<HTMLButtonElement>('[data-lb-next]');
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const parser = new DOMParser();
  const cache = new Map<string, Promise<Element | null>>();
  const fmt = (n: number) => n.toLocaleString('en-US');
  let baseTitle = document.title;
  let current = '';
  let pushed = false;
  let closingFromHistory = false;
  let returnFocus: HTMLElement | null = null;

  // The list can be swapped for another one (filters), so it is looked up every time.
  const grid = () => document.querySelector<HTMLElement>('[data-sgrid]');
  interface Item {
    href: string;
    link: HTMLAnchorElement;
    card: HTMLElement;
    img: HTMLImageElement | null;
  }
  /** The cards in reading order. */
  const items = (): Item[] =>
    [...(grid()?.querySelectorAll<HTMLAnchorElement>('[data-ccard-link]') ?? [])].map((link) => {
      const card = link.closest<HTMLElement>('[data-ccard]')!;
      return { href: new URL(link.href).pathname, link, card, img: card.querySelector('img') };
    });

  const fetchFocus = (href: string) => {
    let hit = cache.get(href);
    if (!hit) {
      hit = fetch(href, { headers: { Accept: 'text/html' } })
        .then((r) => (r.ok ? r.text() : Promise.reject(r.status)))
        .then((html) =>
          parser.parseFromString(html, 'text/html').querySelector('[data-section-focus]'),
        )
        .catch(() => null);
      cache.set(href, hit);
    }
    return hit;
  };
  /** Page and picture of a neighbor, so a step shows both at once. */
  const warm = (item: Item | undefined) => {
    if (!item) return;
    void fetchFocus(item.href);
    if (item.img) new Image().src = item.img.src;
  };

  const adopt = (el: Element) => {
    const node = document.importNode(el, true) as HTMLElement;
    // One h1 per page: inside the dialog the title is a section heading.
    node.querySelectorAll('h1').forEach((h1) => {
      const h2 = document.createElement('h2');
      for (const attr of Array.from(h1.attributes)) h2.setAttribute(attr.name, attr.value);
      h2.innerHTML = h1.innerHTML;
      h1.replaceWith(h2);
    });
    return node;
  };

  const make = (tag: string, className: string, ...kids: (Node | string)[]) => {
    const el = document.createElement(tag);
    el.className = className;
    kids.forEach((k) => el.appendChild(typeof k === 'string' ? document.createTextNode(k) : k));
    return el;
  };
  /** What we already have: the name and the picture on the card, in SectionFocus's own shape. */
  const quick = ({ card, img }: Item) => {
    if (!img) return null;
    const size = (side: string, usual: number) => Number(img.getAttribute(side)) || usual;
    const [width, height] = [size('width', 1440), size('height', 900)];
    const picture = make('img', 'sf__img') as HTMLImageElement;
    picture.src = img.src;
    picture.alt = img.alt;
    picture.width = width;
    picture.height = height;
    const plate = make('div', 'sf__plate', picture);
    plate.setAttribute('style', `--w:${width};--h:${height}`);
    const narrow = width < 1000;
    const phone = card.classList.contains('ccard--mobile');
    return make(
      'div',
      `sf sf--${phone ? 'mobile' : 'desktop'}${narrow ? ' sf--narrow' : ''}${
        height > (narrow ? 1400 : 1100) ? ' sf--long' : ''
      }`,
      make(
        'header',
        'sf__head',
        make(
          'div',
          'sf__id',
          make('h2', 'sf__title display-md', card.dataset.title ?? ''),
          make('div', 'sf__tags', make('span', 'sf__where', card.dataset.where ?? '')),
        ),
      ),
      make('figure', 'sf__figure', plate),
    );
  };

  /** The thumbnails under the picture: built once per list, then only the current one moves. */
  let stripOf = '';
  const renderStrip = (list: Item[]) => {
    strip.hidden = list.length < 2;
    const key = list.map((x) => x.href).join();
    if (key !== stripOf) {
      stripOf = key;
      strip.replaceChildren(
        ...list.map(({ href, img }, i) => {
          const b = make('button', 'lb__thumb') as HTMLButtonElement;
          b.type = 'button';
          b.dataset.lbThumb = href;
          b.setAttribute('aria-label', img?.alt || `Section ${i + 1}`);
          if (img?.src) {
            const thumb = new Image();
            thumb.src = img.currentSrc || img.src;
            thumb.alt = '';
            thumb.loading = 'lazy';
            thumb.decoding = 'async';
            b.appendChild(thumb);
          }
          return b;
        }),
      );
    }
    strip.querySelectorAll<HTMLElement>('.lb__thumb').forEach((b) => {
      const on = b.dataset.lbThumb === current;
      b.toggleAttribute('aria-current', on);
      if (on)
        b.scrollIntoView({
          inline: 'center',
          block: 'nearest',
          behavior: reduceMotion ? 'auto' : 'smooth',
        });
    });
  };

  const syncNav = () => {
    const list = items();
    const i = list.findIndex((x) => x.href === current);
    pos.textContent = fmt(i + 1);
    totalEl.textContent = fmt(Number(grid()?.dataset.total ?? 0));
    const more = !!grid()?.querySelector('[data-sgrid-more]');
    prevBtns.forEach((b) => (b.disabled = i <= 0));
    nextBtns.forEach((b) => (b.disabled = i >= list.length - 1 && !more));
    renderStrip(list);
    return { list, i };
  };

  async function show(href: string, mode: 'push' | 'replace' | 'none') {
    if (!dialog.open) {
      baseTitle = document.title;
      dialog.showModal();
      document.documentElement.classList.add('lb-open');
    }
    current = href;
    const { list, i } = syncNav();
    pageLink.href = href;
    if (mode === 'push') {
      history.pushState({ lb: href }, '', href);
      pushed = true;
    } else if (mode === 'replace') {
      history.replaceState({ lb: href }, '', href);
    }
    const now = list[i] && quick(list[i]);
    if (now) body.replaceChildren(now);
    body.scrollTop = 0;
    body.setAttribute('aria-busy', 'true');
    const el = await fetchFocus(href);
    if (current !== href) return;
    if (!el) {
      location.href = href;
      return;
    }
    const node = adopt(el);
    // The picture that is on screen stays; only what is around it is new.
    const shown = body.querySelector('.sf__img');
    const same = node.querySelector<HTMLImageElement>('.sf__img');
    if (shown && same && shown.getAttribute('src') === same.getAttribute('src'))
      same.replaceWith(shown);
    body.replaceChildren(node);
    body.removeAttribute('aria-busy');
    const plate = node.querySelector('.sf__plate');
    if (plate && plate.scrollHeight <= plate.clientHeight + 1) node.classList.add('is-open');
    document.dispatchEvent(new CustomEvent('saved:sync'));
    const title = node.dataset.title ?? 'Section';
    dialog.setAttribute('aria-label', title);
    live.textContent = `${title}, ${i + 1} of ${totalEl.textContent}`;
    document.title = `${title} | ${baseTitle.split(' | ').pop()}`;
    warm(list[i + 1]);
    warm(list[i - 1]);
  }

  function step(dir: -1 | 1) {
    const { list, i } = syncNav();
    const target = list[i + dir];
    if (target) return void show(target.href, 'replace');
    if (dir === 1 && grid()?.querySelector('[data-sgrid-more]')) {
      nextBtns.forEach((b) => (b.disabled = true));
      document.dispatchEvent(
        new CustomEvent('sgrid:more', { detail: { done: (ok: boolean) => ok && step(1) } }),
      );
    }
  }

  const close = () => dialog.open && dialog.close();

  dialog.addEventListener('close', () => {
    document.documentElement.classList.remove('lb-open');
    document.title = baseTitle;
    // Back to the card that was last on screen, not the one that was opened first.
    const last = items().find((x) => x.href === current)?.link;
    body.replaceChildren();
    current = '';
    if (pushed && !closingFromHistory) history.back();
    pushed = false;
    closingFromHistory = false;
    const target = last ?? returnFocus;
    target?.focus({ preventScroll: true });
    const box = target?.closest('[data-ccard]')?.getBoundingClientRect();
    if (box && (box.bottom < 80 || box.top > innerHeight - 40))
      target?.closest('[data-ccard]')?.scrollIntoView({ block: 'center' });
  });

  document.addEventListener('click', (event) => {
    const link = (event.target as HTMLElement).closest<HTMLAnchorElement>('[data-ccard-link]');
    if (!link || !grid()?.contains(link)) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0)
      return;
    event.preventDefault();
    returnFocus = link;
    void show(new URL(link.href).pathname, 'push');
  });

  // Resting on a card (not passing over it) fetches what the viewer will need.
  let rest = 0;
  document.addEventListener(
    'pointerenter',
    (event) => {
      const link = (event.target as HTMLElement).closest?.<HTMLAnchorElement>('[data-ccard-link]');
      if (!link || event.pointerType !== 'mouse' || !grid()?.contains(link)) return;
      clearTimeout(rest);
      rest = window.setTimeout(() => void fetchFocus(new URL(link.href).pathname), 90);
      link.addEventListener('pointerleave', () => clearTimeout(rest), { once: true });
    },
    true,
  );

  // Keep Tab inside the dialog (a modal <dialog> alone lets focus escape to the browser UI).
  dialog.addEventListener('keydown', (event) => {
    if (event.key !== 'Tab') return;
    const stops = $$('a[href], button:not([disabled])').filter((el) => el.offsetParent !== null);
    const [first, last] = [stops[0], stops.at(-1)];
    const active = document.activeElement;
    const [edge, other] = event.shiftKey ? [first, last] : [last, first];
    if (other && (active === edge || !dialog.contains(active))) {
      event.preventDefault();
      other.focus();
    }
  });

  dialog.addEventListener('click', (event) => {
    const target = event.target as HTMLElement;
    if (target === dialog || target.closest('[data-lb-close]')) return void close();
    if (target.closest('[data-lb-prev]')) return step(-1);
    if (target.closest('[data-lb-next]')) return step(1);
    const thumb = target.closest<HTMLElement>('[data-lb-thumb]');
    if (thumb?.dataset.lbThumb && thumb.dataset.lbThumb !== current)
      return void show(thumb.dataset.lbThumb, 'replace');
    if (target.closest('[data-sf-rest]')) body.querySelector('.sf')?.classList.add('is-open');
  });

  dialog.addEventListener('keydown', (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if ((event.target as HTMLElement).closest('input, textarea, select')) return;
    const list = items();
    const jump = { ArrowLeft: -1, ArrowRight: 1, Home: 0, End: 0 }[event.key];
    if (jump === undefined) return;
    event.preventDefault();
    if (jump) return step(jump as -1 | 1);
    const target = event.key === 'Home' ? list[0] : list.at(-1);
    if (target && target.href !== current) void show(target.href, 'replace');
  });

  // Swipe left/right on touch screens.
  let start = [0, 0] as [number, number];
  const passive = { passive: true };
  body.addEventListener(
    'touchstart',
    ({ changedTouches: [t] }) => {
      if (t) start = [t.clientX, t.clientY];
    },
    passive,
  );
  body.addEventListener(
    'touchend',
    ({ changedTouches: [t] }) => {
      if (!t) return;
      const dx = t.clientX - start[0];
      if (Math.abs(dx) > 64 && Math.abs(t.clientY - start[1]) < 40) step(dx < 0 ? 1 : -1);
    },
    passive,
  );

  window.addEventListener('popstate', (event) => {
    const href = (event.state as { lb?: string } | null)?.lb;
    if (href) {
      void show(href, 'none');
      pushed = true;
    } else if (dialog.open) {
      closingFromHistory = true;
      close();
    }
  });

  document.addEventListener('sgrid:append', () => {
    if (dialog.open) syncNav();
  });
}
