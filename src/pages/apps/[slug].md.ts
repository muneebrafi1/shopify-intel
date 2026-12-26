/** The app page as text, at /apps/<slug>.md. */
import { appDoc } from '~/server/markdown/app';
import { markdownRoute } from '~/server/markdown/route';

export const prerender = false;
export const GET = markdownRoute('slug', appDoc);
