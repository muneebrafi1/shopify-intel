/** The industry page as text, at /stores/category/<slug>.md. */
import { industryDoc } from '~/server/markdown/industry';
import { markdownRoute } from '~/server/markdown/route';

export const prerender = false;
export const GET = markdownRoute('slug', industryDoc);
