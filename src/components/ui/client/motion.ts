/**
 * Shared, optional motion. Everything here is a no-op under prefers-reduced-motion (the CSS
 * durations collapse to 0 and .reveal never hides anything), and content never depends on it.
 *
 *  - `.reveal`     fades + rises 8px once when it enters the viewport (home and Pro only).
 *                  Stagger siblings with style="--reveal-delay: 80ms".
 *  - `.spotlight`  a soft radial highlight follows the cursor (home feature cards only).
 */
const root = document.documentElement;
// Tells the <head> fallback timer that reveals are handled (otherwise it un-hides them).
root.dataset.motion = 'on';

const reveals = document.querySelectorAll<HTMLElement>('.reveal');
if (reveals.length) {
  if (!('IntersectionObserver' in window)) {
    reveals.forEach((el) => el.classList.add('is-in'));
  } else {
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.add('is-in');
          io.unobserve(entry.target);
        }
      },
      { rootMargin: '0px 0px -6% 0px' },
    );
    reveals.forEach((el) => io.observe(el));
  }
}

if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
  let frame = 0;
  let target: HTMLElement | null = null;
  let x = 0;
  let y = 0;
  document.addEventListener(
    'pointermove',
    (event) => {
      target = (event.target as Element | null)?.closest?.<HTMLElement>('.spotlight') ?? null;
      if (!target) return;
      x = event.clientX;
      y = event.clientY;
      frame ||= requestAnimationFrame(() => {
        frame = 0;
        if (!target) return;
        const r = target.getBoundingClientRect();
        target.style.setProperty('--mx', `${Math.round(x - r.left)}px`);
        target.style.setProperty('--my', `${Math.round(y - r.top)}px`);
      });
    },
    { passive: true },
  );
}

// Keep the browser's back/forward scroll position even when view transitions run,
// and re-apply it after late images shift the page (catalogue grids especially).
if ('scrollRestoration' in history) history.scrollRestoration = 'auto';
const scrollKey = () => `vitrine:scroll:${location.pathname}${location.search}`;
window.addEventListener('pagehide', () => {
  try {
    sessionStorage.setItem(scrollKey(), String(Math.round(scrollY)));
  } catch {
    /* private mode */
  }
});
window.addEventListener('pageshow', (event) => {
  if (event.persisted) return;
  let y = 0;
  try {
    y = Number(sessionStorage.getItem(scrollKey()) ?? 0);
  } catch {
    y = 0;
  }
  if (!y) return;
  const restore = () => {
    if (Math.abs(scrollY - y) > 2) scrollTo(0, y);
  };
  restore();
  requestAnimationFrame(restore);
  window.setTimeout(restore, 160);
});

// Prefetch in-site catalogue pages on hover or focus of chrome links, skipped on a
// data-saving connection so we don't spend bandwidth for a card someone never opens.
const canPrefetch = () =>
  !matchMedia('(prefers-reduced-data: reduce)').matches &&
  !(
    'connection' in navigator &&
    (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData
  );
const prefetched = new Set<string>();
const prefetchHref = (href: string) => {
  if (!canPrefetch() || !href || prefetched.has(href)) return;
  let url: URL;
  try {
    url = new URL(href, location.href);
  } catch {
    return;
  }
  if (url.origin !== location.origin) return;
  if (url.pathname === location.pathname && url.search === location.search) return;
  if (/\.(webp|png|jpe?g|gif|svg|css|js|json|woff2?)(\?|$)/i.test(url.pathname)) return;
  prefetched.add(href);
  const link = document.createElement('link');
  link.rel = 'prefetch';
  link.as = 'document';
  link.href = url.href;
  document.head.appendChild(link);
};
document.addEventListener(
  'pointerenter',
  (event) => {
    const a = (event.target as Element | null)?.closest?.(
      '.header a[href], .bnav a[href], .pager a[href], .paths a[href], main a[href^="/"], a[data-prefetch]',
    ) as HTMLAnchorElement | null;
    if (a) prefetchHref(a.href);
  },
  true,
);
document.addEventListener('focusin', (event) => {
  const a = (event.target as Element | null)?.closest?.(
    '.header a[href], .bnav a[href], .pager a[href], .paths a[href], main a[href^="/"], a[data-prefetch]',
  ) as HTMLAnchorElement | null;
  if (a) prefetchHref(a.href);
});
