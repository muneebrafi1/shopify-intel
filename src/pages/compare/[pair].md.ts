/** The comparison as text, at /compare/<a>-vs-<b>.md. */
import { compareDoc } from '~/server/markdown/compare';
import { markdownRoute } from '~/server/markdown/route';

export const prerender = false;
export const GET = markdownRoute('pair', compareDoc);
