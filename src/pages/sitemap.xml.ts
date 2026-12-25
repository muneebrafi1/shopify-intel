import type { APIRoute } from 'astro';
import { serveSitemap } from '~/server/sitemap-response';

export const prerender = false;

export const GET: APIRoute = ({ site, url }) => serveSitemap('index', (site ?? url).origin);

export const HEAD: APIRoute = GET;
