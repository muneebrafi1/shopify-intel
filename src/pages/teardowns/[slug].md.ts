/** The teardown as text, at /teardowns/<slug>.md. */
import { teardownDoc } from '~/server/markdown/teardown';
import { markdownRoute } from '~/server/markdown/route';

export const prerender = false;
export const GET = markdownRoute('slug', teardownDoc);
