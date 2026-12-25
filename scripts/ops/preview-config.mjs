#!/usr/bin/env node
/**
 * Rewrites wrangler.jsonc in place so a build deploys to the existing preview (Worker, D1 and R2
 * bucket named vitrine-preview). Used by .github/workflows/deploy-preview.yml on a throwaway
 * checkout; don't commit the result.
 *
 *   PREVIEW_D1_ID=<uuid> node scripts/ops/preview-config.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const id = process.env.PREVIEW_D1_ID ?? '';
if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) {
  console.error('Set the PREVIEW_D1_ID secret to the id of the "vitrine-preview" D1 database.');
  process.exit(1);
}
const file = join(new URL('../..', import.meta.url).pathname, 'wrangler.jsonc');
const swaps = [
  [/"name": "shopify-intel"/, '"name": "vitrine-preview"'],
  [/"database_name": "shopify-intel"/, '"database_name": "vitrine-preview"'],
  [/"database_id": "[^"]+"/, `"database_id": "${id}"`],
  [/"bucket_name": "shopify-intel-media"/, '"bucket_name": "vitrine-preview-media"'],
];
let text = readFileSync(file, 'utf8');
for (const [from, to] of swaps) {
  if (!from.test(text)) throw new Error(`wrangler.jsonc: ${from} not found`);
  text = text.replace(from, to);
}
writeFileSync(file, text);
console.log('wrangler.jsonc now points at the preview Worker, D1 and R2 bucket.');
