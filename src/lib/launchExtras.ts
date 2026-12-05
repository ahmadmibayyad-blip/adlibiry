/**
 * Starts a Full store's extra products as product pages in the same store, one after another (each its own launch, so each counts
 * against the Pro product allowance). Only the first `fit` are started; the rest are skipped. A failure doesn't stop the others.
 */
export async function startExtras<T>(extras: T[], start: (extra: T) => Promise<unknown>, fit: number): Promise<{ started: number; skipped: number; failed: string[] }> {
  const todo = extras.slice(0, Math.max(0, fit));
  const failed: string[] = [];
  let started = 0;
  for (const extra of todo) {
    try {
      await start(extra);
      started += 1;
    } catch (err) {
      failed.push(err instanceof Error ? err.message : "couldn't start");
    }
  }
  return { started, skipped: extras.length - todo.length, failed };
}

/** The toast text for what startExtras did, or null when there were no extras. */
export function extrasSummary(r: { started: number; skipped: number; failed: string[] }): { ok: string | null; problem: string | null } {
  const s = (n: number) => (n === 1 ? "" : "s");
  return {
    ok: r.started ? `${r.started} more product${s(r.started)} added to the store as product page${s(r.started)}` : null,
    problem:
      r.skipped || r.failed.length
        ? [
            r.skipped ? `${r.skipped} not added: your Pro plan has no launches left for ${r.skipped === 1 ? "it" : "them"}` : "",
            r.failed.length ? `${r.failed.length} couldn't be started${r.failed[0] ? ` (${r.failed[0]})` : ""}` : "",
          ]
            .filter(Boolean)
            .join(". ")
        : null,
  };
}

/** The product links typed in a box (one per line, or separated by spaces or commas): http(s) only, no repeats, at most `max`. */
export function parseProductLinks(text: string, max: number): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of text.split(/[\s,]+/)) {
    const link = raw.trim();
    if (!/^https?:\/\/\S+\.\S+/i.test(link)) continue;
    const key = link.replace(/\/+$/, "").toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(link);
    if (out.length >= max) break;
  }
  return out;
}
