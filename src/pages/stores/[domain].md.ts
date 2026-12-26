/** The store page as text, at /stores/<domain>.md. */
import { storeDoc } from '~/server/markdown/store';
import { markdownRoute } from '~/server/markdown/route';

export const prerender = false;
export const GET = markdownRoute('domain', storeDoc);
