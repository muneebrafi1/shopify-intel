/** The section type page as text, at /sections/<type>.md. */
import { sectionTypeDoc } from '~/server/markdown/section-type';
import { markdownRoute } from '~/server/markdown/route';

export const prerender = false;
export const GET = markdownRoute('type', sectionTypeDoc);
