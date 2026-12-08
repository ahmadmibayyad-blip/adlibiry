"use node";

// Reads the reviews on any product page (lib/anyReviews.ts has the parsing): the page's own review data first,
// then a small AI request that copies reviews from its text, kept only when its words are on the page.
// Used by Launch (launchRun.ts supplierReviews) and Sales page from a link (screenPagesAi.ts). Never throws.

import { claudeClient } from "./claudeClient";
import { fetchPage } from "./pageFetch";
import { PAGE_REVIEWS_PROMPT, mergeReviews, pageReviewsAsSupplier, pageText, reviewsFromJsonLd, reviewsFromJudgeMe, sourceLabel, verifiedFromText, type PageReviews } from "./anyReviews";
import { aliexpressId, aliexpressIds, combineListings, parseListing, reviewsEndpoint, type SupplierReviews } from "./supplierReviews";

const EMPTY: PageReviews = { items: [] };

export async function readPageReviews(url: string): Promise<PageReviews> {
  const source = sourceLabel(url);
  if (!source) return EMPTY;
  try {
    const html = await fetchPage(url);
    if (!html) return EMPTY;
    const ld = reviewsFromJsonLd(html, source);
    const jdgm = reviewsFromJudgeMe(html, source);
    const summary = { average: ld.average ?? jdgm.average, total: ld.total ?? jdgm.total };
    const found = [...ld.items, ...jdgm.items];
    if (found.length >= 3) return { ...summary, items: found };
    const text = pageText(html);
    if (text.length < 200 || !process.env.ANTHROPIC_API_KEY) return { ...summary, items: found };
    const message = await claudeClient().messages.create(
      { model: "claude-haiku-5-5", max_tokens: 4000, messages: [{ role: "user", content: PAGE_REVIEWS_PROMPT(text) }] },
      { timeout: 60_000, maxRetries: 1 },
    );
    const answer = message.content.map((b) => (b.type === "text" ? b.text : "")).join("");
    let raw: unknown = null;
    try {
      raw = JSON.parse(answer.slice(answer.indexOf("{"), answer.lastIndexOf("}") + 1));
    } catch {
      raw = null;
    }
    return { ...summary, items: [...found, ...verifiedFromText(raw, text, source)] };
  } catch (e) {
    console.warn("Page reviews failed", url, e instanceof Error ? e.message : e);
    return EMPTY;
  }
}

/** The links in a reviews box (one per line, or separated by spaces or commas), at most 3. */
export const reviewLinks = (text: string | undefined): string[] =>
  [...new Set((text ?? "").split(/[\s,]+/).filter((l) => /^https?:\/\//i.test(l)))].slice(0, 3);

/** Reviews from up to 3 links as one list: AliExpress listings through their reviews API, other pages read above. */
export async function readReviews(links: string[], max = 6): Promise<SupplierReviews | null> {
  const ids = aliexpressIds(links.join(" "));
  const others = links.filter((l) => !aliexpressId(l));
  const listings = await Promise.all(
    ids.map(async (id) => {
      try {
        const res = await fetch(reviewsEndpoint(id), {
          signal: AbortSignal.timeout(15_000),
          headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0 Safari/537.36", Accept: "application/json" },
        });
        return res.ok ? parseListing(await res.json().catch(() => null)) : null;
      } catch (e) {
        console.warn("AliExpress reviews failed", e);
        return null;
      }
    }),
  );
  const pages = await Promise.all(others.map((url) => readPageReviews(url)));
  return mergeReviews(combineListings(listings, max), pageReviewsAsSupplier(pages, max), max);
}
