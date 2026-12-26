/** URL helpers for the pages of a store (?page=&device=; the home page is the default). */
import { CORE_PAGE_TYPES, type Device } from '~/lib/taxonomy';

export const DEFAULT_PAGE = 'home';

/**
 * Link to one page of a store. Without a device the viewer shows the phone page on phones and the
 * desktop page on wider screens; name the device when the link points at one of them (a section
 * only exists on its own capture).
 */
export function plateHref(
  basePath: string,
  page: string,
  device: Device | null,
  hash = '',
): string {
  const sp = new URLSearchParams();
  if (page !== DEFAULT_PAGE) sp.set('page', page);
  if (device) sp.set('device', device);
  const qs = sp.toString();
  return `${basePath}${qs ? `?${qs}` : ''}${hash}`;
}

/** The page and device in the URL; device is null when the URL leaves it to the screen. */
export function parsePlate(url: URL, available: string[]): { page: string; device: Device | null } {
  const page = url.searchParams.get('page') ?? DEFAULT_PAGE;
  const d = url.searchParams.get('device');
  const known = available.length ? available : (CORE_PAGE_TYPES as string[]);
  return {
    page: known.includes(page) ? page : (known[0] ?? DEFAULT_PAGE),
    device: d === 'mobile' || d === 'desktop' ? d : null,
  };
}
