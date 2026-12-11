import { pexelsSearchUrl, pickPhoto, placeholders, withPhotos, type PhotoCredit } from "./pexels";

/** The page's placeholder photos swapped for matching Pexels photos (lib/pexels.ts); as it was without PEXELS_API_KEY. */
export async function realPhotos(html: string): Promise<{ html: string; credits: PhotoCredit[] }> {
  const key = process.env.PEXELS_API_KEY?.trim();
  const wanted = placeholders(html).slice(0, 12);
  if (!key || !wanted.length) return { html, credits: [] };
  const used = new Set<number>();
  const photos = new Map<string, string>();
  const credits: PhotoCredit[] = [];
  for (const p of wanted) {
    try {
      const res = await fetch(pexelsSearchUrl(p), { headers: { Authorization: key }, signal: AbortSignal.timeout(10_000) });
      if (!res.ok) {
        console.warn("Pexels:", res.status);
        if (res.status === 429 || res.status === 401) break; // out of searches this hour, or a bad key
        continue;
      }
      const picked = pickPhoto(await res.json().catch(() => null), p, used);
      if (!picked) continue;
      photos.set(p.url, picked.src);
      if (!credits.some((c) => c.photographerUrl === picked.credit.photographerUrl)) credits.push(picked.credit);
    } catch {
      // keep this placeholder
    }
  }
  return { html: withPhotos(html, photos), credits };
}
