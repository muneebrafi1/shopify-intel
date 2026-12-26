/** /llms.txt: what this site is and where things are, for AI assistants (server/markdown/llms.ts). */
import { llmsTxt } from '~/server/markdown/llms';
import { llmsRoute } from '~/server/markdown/route';

export const prerender = false;
export const GET = llmsRoute(llmsTxt);
