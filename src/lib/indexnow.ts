/**
 * IndexNow (indexnow.org): a site tells Bing and others which addresses changed. They trust the
 * message when the key in it is also served at /<key>.txt. The key is public by design, but it is
 * the owner's: it comes from the INDEXNOW_KEY variable, never from the repo. No imports, so
 * scripts/ops/indexnow.ts can read it too.
 */
/** 8 to 128 letters, digits and hyphens. */
export const isIndexNowKey = (key: string | undefined): key is string =>
  !!key && /^[A-Za-z0-9-]{8,128}$/.test(key);
