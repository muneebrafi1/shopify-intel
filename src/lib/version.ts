/** Highest version in a list, compared part by part ("9.10.0" beats "9.3.0"). */
export function latestVersion(versions: readonly (string | null)[]): string | null {
  const parts = (v: string) => v.split(/[.-]/).map((x) => Number.parseInt(x, 10) || 0);
  let best: string | null = null;
  for (const v of versions) {
    if (!v) continue;
    if (!best) {
      best = v;
      continue;
    }
    const a = parts(v);
    const b = parts(best);
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      const d = (a[i] ?? 0) - (b[i] ?? 0);
      if (d !== 0) {
        if (d > 0) best = v;
        break;
      }
    }
  }
  return best;
}
