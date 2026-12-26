/** Which of our app pages a detected app belongs to. Rules can name an app by an older alias. */
import type { Db } from '../db/types.ts';

/** Detected slug → slug of the app we have a page for. Slugs without one are left out. */
export async function appPagesFor(db: Db, slugs: readonly string[]): Promise<Map<string, string>> {
  if (slugs.length === 0) return new Map();
  const rows = await db.all<{ found: string; slug: string }>(
    `SELECT a.slug AS found, a.slug FROM apps a
     WHERE a.status = 'active' AND a.slug IN (SELECT value FROM json_each(?1))
     UNION
     SELECT al.slug AS found, a.slug FROM app_aliases al
     JOIN apps a ON a.id = al.app_id AND a.status = 'active'
     WHERE al.slug IN (SELECT value FROM json_each(?1))`,
    [JSON.stringify(slugs)],
  );
  return new Map(rows.map((r) => [r.found, r.slug]));
}
