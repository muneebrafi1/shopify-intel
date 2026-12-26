/** The app category page as text, at /apps/categories/<slug>.md. */
import { appCategoryDoc } from '~/server/markdown/app-category';
import { markdownRoute } from '~/server/markdown/route';

export const prerender = false;
export const GET = markdownRoute('slug', appCategoryDoc);
