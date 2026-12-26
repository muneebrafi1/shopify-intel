/** /llms-full.txt: the same with the main numbers and every list (server/markdown/llms.ts). */
import { llmsFullTxt } from '~/server/markdown/llms';
import { llmsRoute } from '~/server/markdown/route';

export const prerender = false;
export const GET = llmsRoute(llmsFullTxt);
