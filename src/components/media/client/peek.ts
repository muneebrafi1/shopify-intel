/**
 * Look down a page without opening it: while a mouse rests on a tile marked `data-peek`, the full
 * capture is laid over it and glides from top to bottom at reading speed. Leaving sends it back up.
 * Only with a fine pointer that hovers, never with reduced motion or data saving, and the full
 * picture is only fetched after the pointer has stayed for a moment.
 */
const REST_MS = 220;
const PX_PER_SECOND = 260;

const allowed = () =>
  matchMedia('(hover: hover) and (pointer: fine)').matches &&
  !matchMedia('(prefers-reduced-motion: reduce)').matches &&
  !(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;

function start(tile: HTMLElement): void {
  let whole = tile.querySelector<HTMLImageElement>('.shot__whole');
  if (!whole) {
    whole = new Image();
    whole.className = 'shot__whole';
    whole.alt = '';
    whole.decoding = 'async';
    whole.src = tile.dataset.peek!;
    tile.insertAdjacentElement('beforeend', whole);
  }
  const picture = whole;
  void picture.decode().then(
    () => {
      if (!tile.matches('[data-peeking]')) return;
      const travel = picture.offsetHeight - tile.offsetHeight;
      if (travel < 40) return;
      picture.style.setProperty('--peek-to', `${-travel}px`);
      picture.style.setProperty('--peek-time', `${Math.round((travel / PX_PER_SECOND) * 1000)}ms`);
      picture.classList.add('is-on');
    },
    () => picture.remove(),
  );
}

let timer = 0;
/** The pointer usually rests on the card's link, which lies over the tile. */
const tileOf = (target: EventTarget | null): HTMLElement | null =>
  target instanceof Element
    ? (target.closest('article, li, a, [data-peek]')?.querySelector<HTMLElement>('[data-peek]') ??
      target.closest<HTMLElement>('[data-peek]'))
    : null;

document.addEventListener('pointerover', (event) => {
  if (event.pointerType !== 'mouse') return;
  const tile = tileOf(event.target);
  const active = document.querySelector<HTMLElement>('[data-peeking]');
  if (tile === active) return;
  clearTimeout(timer);
  if (active) {
    delete active.dataset.peeking;
    active.querySelector('.shot__whole')?.classList.remove('is-on');
  }
  if (!tile || !allowed()) return;
  tile.dataset.peeking = '';
  timer = window.setTimeout(() => start(tile), REST_MS);
});
