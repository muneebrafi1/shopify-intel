/** The alternatives page as text, at /alternatives/<slug>.md. */
import { alternativesDoc } from '~/server/markdown/alternatives';
import { markdownRoute } from '~/server/markdown/route';

export const prerender = false;
export const GET = markdownRoute('slug', alternativesDoc);
