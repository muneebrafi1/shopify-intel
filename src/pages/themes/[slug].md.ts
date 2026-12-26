/** The theme page as text, at /themes/<slug>.md. */
import { themeDoc } from '~/server/markdown/theme';
import { markdownRoute } from '~/server/markdown/route';

export const prerender = false;
export const GET = markdownRoute('slug', themeDoc);
