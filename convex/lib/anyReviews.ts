// Reviews from any product page (Launch → Reviews, Sales page from a link), next to AliExpress's own API
// (lib/supplierReviews.ts). Every review keeps where it came from (`source`, e.g. "Amazon" or "nordicstore.dk"),
// and the store shows it as "Buyer on Amazon": real buyers of the same product, never presented as the store's own.
// Read in this order: the page's schema.org Review data, Judge.me's server-rendered widget, then (launchRun /
// screenPagesAi) a small AI request that copies reviews from the page's text, kept only when its words are on the page.

import type { SupplierReview, SupplierReviews } from "./supplierReviews";

export type PageReview = SupplierReview & { source: string };
export type PageReviews = { average?: number; total?: number; items: PageReview[] };

const SOURCES: [RegExp, string][] = [
  [/(^|\.)amazon\.[a-z.]+$/, "Amazon"],
  [/(^|\.)aliexpress\.[a-z.]+$/, "AliExpress"],
  [/(^|\.)temu\.com$/, "Temu"],
  [/(^|\.)ebay\.[a-z.]+$/, "eBay"],
  [/(^|\.)etsy\.com$/, "Etsy"],
  [/(^|\.)walmart\.com$/, "Walmart"],
  [/(^|\.)trustpilot\.com$/, "Trustpilot"],
];

/** What a review from this link is labelled with: the marketplace's name, else the store's domain. */
export function sourceLabel(url: string): string {
  let host = "";
  try {
    host = new URL(url.trim()).hostname.toLowerCase();
  } catch {
    return "";
  }
  return SOURCES.find(([re]) => re.test(host))?.[1] ?? host.replace(/^www\./, "");
}

const decode = (s: string) =>
  s
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;|&#x27;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCharCode(Number(n)))
    .replace(/\s+/g, " ")
    .trim();

/** The page's visible text (no scripts or styles), for the AI and for checking what it copied. */
export function pageText(html: string, max = 60_000): string {
  return decode(html.replace(/<(script|style|noscript|svg|template)[\s\S]*?<\/\1>/gi, " ")).slice(0, max);
}

const clean = (r: { name?: unknown; rating?: unknown; text?: unknown; date?: unknown; country?: unknown; images?: unknown }, source: string): PageReview | null => {
  const text = typeof r.text === "string" ? decode(r.text).slice(0, 400) : "";
  const rating = Math.round(Number(r.rating));
  if (text.length < 20 || !(rating >= 1 && rating <= 5)) return null;
  const name = typeof r.name === "string" ? decode(r.name).slice(0, 20) : "";
  return {
    name: /anonym|^a customer$|^customer$/i.test(name) ? "" : name,
    country: typeof r.country === "string" && /^[A-Z]{2}$/.test(r.country) ? r.country : "",
    rating,
    text,
    date: typeof r.date === "string" ? r.date.slice(0, 20) : "",
    images: Array.isArray(r.images) ? r.images.filter((u): u is string => typeof u === "string" && /^https:\/\//.test(u)).slice(0, 3) : [],
    source,
  };
};

type Ld = Record<string, unknown>;
const asList = (x: unknown): Ld[] => (Array.isArray(x) ? x : x && typeof x === "object" ? [x] : []).filter((v): v is Ld => !!v && typeof v === "object");

/** schema.org Review and AggregateRating in the page's JSON-LD (Shopify review apps, Amazon, many stores). */
export function reviewsFromJsonLd(html: string, source: string): PageReviews {
  const items: PageReview[] = [];
  let average: number | undefined;
  let total: number | undefined;
  const visit = (node: Ld) => {
    const agg = asList(node.aggregateRating)[0];
    if (agg && average === undefined) {
      const a = Number(agg.ratingValue);
      const n = Number(agg.reviewCount ?? agg.ratingCount);
      if (a > 0 && a <= 5) average = Math.round(a * 10) / 10;
      if (n > 0) total = Math.round(n);
    }
    for (const r of asList(node.review)) {
      const author = asList(r.author)[0];
      const rating = asList(r.reviewRating)[0];
      const one = clean({ name: author?.name ?? r.author, rating: rating?.ratingValue, text: r.reviewBody ?? r.description, date: r.datePublished }, source);
      if (one) items.push(one);
    }
    for (const v of Object.values(node)) for (const child of asList(v)) if (child !== node) visit(child);
  };
  for (const m of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      for (const node of asList(JSON.parse(m[1].trim()) as unknown)) visit(node);
    } catch {
      // a broken block: skip it
    }
  }
  return { average, total, items };
}

/** Judge.me's widget as the store renders it (.jdgm-rev blocks with data-score). */
export function reviewsFromJudgeMe(html: string, source: string): PageReviews {
  const items: PageReview[] = [];
  for (const m of html.matchAll(/<div[^>]+class=["'][^"']*\bjdgm-rev\b[^"']*["'][\s\S]*?(?=<div[^>]+class=["'][^"']*\bjdgm-rev\b[^"']*["']|<\/section>|$)/gi)) {
    const block = m[0].slice(0, 20_000);
    const rating = block.match(/data-score=["'](\d)/)?.[1];
    const body = block.match(/class=["'][^"']*jdgm-rev__body[^"']*["'][^>]*>([\s\S]*?)<\/div>/i)?.[1];
    const author = block.match(/class=["'][^"']*jdgm-rev__author[^"']*["'][^>]*>([\s\S]*?)<\/span>/i)?.[1];
    const date = block.match(/data-content=["']([^"']{6,30})["']/)?.[1];
    const one = clean({ name: author, rating, text: body, date }, source);
    if (one) items.push(one);
  }
  const avg = Number(html.match(/class=["'][^"']*jdgm-prev-badge["'][^>]*data-average-rating=["']([\d.]+)/i)?.[1]);
  const n = Number(html.match(/data-number-of-reviews=["'](\d+)/i)?.[1]);
  return { ...(avg > 0 && avg <= 5 ? { average: avg } : {}), ...(n > 0 ? { total: n } : {}), items };
}

const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/**
 * Reviews the AI copied from the page's text, kept only when they're really there: the review's words must appear on
 * the page (so nothing written by the AI reaches a store as a buyer's review).
 */
export function verifiedFromText(raw: unknown, text: string, source: string): PageReview[] {
  const page = norm(text);
  const list = Array.isArray(raw) ? raw : (raw as { reviews?: unknown } | null)?.reviews;
  if (!Array.isArray(list)) return [];
  return list
    .map((r) => clean((r ?? {}) as Ld, source))
    .filter((r): r is PageReview => !!r && page.includes(norm(r.text)) && (!r.name || page.includes(norm(r.name))));
}

export const PAGE_REVIEWS_PROMPT = (text: string) =>
  [
    "Below is the text of a product page. Copy the customer reviews that are on it, word for word: don't shorten, fix, translate or invent anything.",
    'Reply with only JSON: {"reviews":[{"name":"reviewer name as written, or empty","rating":1-5,"text":"the review text exactly as on the page","date":"as written, or empty"}]}.',
    'Leave out reviews without a star rating you can read. If there are no reviews, reply {"reviews":[]}.',
    "",
    text,
  ].join("\n");

// Shipping and marketplace talk: true for that seller, not for the store (same rule as the AliExpress reviews).
const OFF_TOPIC = /\b(ship|shipping|shipped|deliver\w*|arriv\w*|package|parcel|courier|tracking|customs|seller|refund|dispute|days? to|weeks? to)\b/i;

/**
 * Reviews from one or more pages as the shape the themes show (adspy.reviews metafield), each with its source.
 * Average and count: the pages' own rating summary when they show one, else those of the reviews read (all of
 * them, low ratings included). Shown: 4–5 stars with text, on topic, at most `max`.
 */
export function pageReviewsAsSupplier(pages: PageReviews[], max = 6): SupplierReviews | null {
  const found = pages.filter((p) => p.items.length);
  if (!found.length) return null;
  const seen = new Set<string>();
  const all = found.flatMap((p) => p.items).filter((r) => {
    const key = norm(r.text);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const shown = all
    .filter((r) => r.rating >= 4 && !OFF_TOPIC.test(r.text))
    .sort((a, b) => b.rating - a.rating || b.images.length - a.images.length || b.text.length - a.text.length)
    .slice(0, max);
  if (!shown.length) return null;
  const withSummary = found.filter((p) => p.average && p.total);
  const total = withSummary.length ? withSummary.reduce((s, p) => s + p.total!, 0) : all.length;
  const average = withSummary.length
    ? withSummary.reduce((s, p) => s + p.average! * p.total!, 0) / total
    : all.reduce((s, r) => s + r.rating, 0) / all.length;
  const stars = [5, 4, 3, 2, 1].map((n) => all.filter((r) => r.rating === n).length);
  return {
    source: "page",
    average: Math.round(average * 10) / 10,
    total,
    // The star bars only when they describe the same reviews as the count.
    stars: withSummary.length ? [] : stars,
    listings: found.length,
    from: [...new Set(shown.map((r) => r.source))].join(", "),
    items: shown,
  };
}

/** AliExpress's reviews and other pages' as one list: counts added, each review keeping its source. */
export function mergeReviews(a: SupplierReviews | null, b: SupplierReviews | null, max = 6): SupplierReviews | null {
  if (!a || !b) return a ?? b;
  const tag = (r: SupplierReviews) => r.items.map((i) => ({ ...i, source: i.source || (r.source === "aliexpress" ? "AliExpress" : "") }));
  const items = [...tag(a), ...tag(b)].sort((x, y) => y.rating - x.rating || y.images.length - x.images.length).slice(0, max);
  const total = a.total + b.total;
  return {
    source: "page",
    average: Math.round(((a.average * a.total + b.average * b.total) / total) * 10) / 10,
    total,
    stars: [],
    listings: a.listings + b.listings,
    from: [...new Set(items.map((i) => i.source).filter(Boolean))].join(", "),
    items,
  };
}
