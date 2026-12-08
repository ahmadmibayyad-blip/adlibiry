import { describe, expect, it } from "vitest";
import { mergeReviews, pageReviewsAsSupplier, pageText, reviewsFromJsonLd, reviewsFromJudgeMe, sourceLabel, verifiedFromText } from "./anyReviews";
import type { SupplierReviews } from "./supplierReviews";

const long = (s: string) => `${s} — it does exactly what it promises and feels well made.`;

describe("reviews from any page", () => {
  it("labels a review with the marketplace's name, else the store's domain", () => {
    expect(sourceLabel("https://www.amazon.de/dp/B0ABC")).toBe("Amazon");
    expect(sourceLabel("https://de.aliexpress.com/item/1005.html")).toBe("AliExpress");
    expect(sourceLabel("https://www.temu.com/x.html")).toBe("Temu");
    expect(sourceLabel("https://www.nordicstore.dk/products/pude")).toBe("nordicstore.dk");
    expect(sourceLabel("not a link")).toBe("");
  });

  it("reads schema.org reviews and the rating summary from JSON-LD", () => {
    const html = `<script type="application/ld+json">${JSON.stringify({
      "@type": "Product",
      aggregateRating: { ratingValue: "4.62", reviewCount: "318" },
      review: [
        { author: { name: "Mette K." }, reviewRating: { ratingValue: 5 }, reviewBody: long("Love this pillow"), datePublished: "2026-11-02" },
        { author: "Anonymous", reviewRating: { ratingValue: "4" }, reviewBody: long("Good value") },
        { author: "Jo", reviewRating: { ratingValue: 5 }, reviewBody: "Too short" },
      ],
    })}</script>`;
    const r = reviewsFromJsonLd(html, "Amazon");
    expect(r).toMatchObject({ average: 4.6, total: 318 });
    expect(r.items).toHaveLength(2);
    expect(r.items[0]).toMatchObject({ name: "Mette K.", rating: 5, source: "Amazon", date: "2026-11-02" });
    expect(r.items[1].name).toBe(""); // anonymous
  });

  it("reads Judge.me's rendered widget", () => {
    const html = `<div class="jdgm-rev jdgm-divider-top" data-score="5"><span class="jdgm-rev__author">Lars</span><div class="jdgm-rev__body"><p>${long("Sleeping better")}</p></div></div>
      <div class="jdgm-rev" data-score="2"><span class="jdgm-rev__author">Kim</span><div class="jdgm-rev__body"><p>${long("Not for me")}</p></div></div>`;
    const r = reviewsFromJudgeMe(html, "nordicstore.dk");
    expect(r.items.map((i) => [i.name, i.rating])).toEqual([["Lars", 5], ["Kim", 2]]);
  });

  it("keeps only reviews the AI copied that are really on the page", () => {
    const text = pageText(`<main><p>Rated 5 of 5 by Sara: ${long("Great mat for the dog")}</p><script>var x = 1</script></main>`);
    expect(text).not.toContain("var x");
    const raw = {
      reviews: [
        { name: "Sara", rating: 5, text: long("Great mat for the dog") },
        { name: "Invented", rating: 5, text: long("A review the page never had") },
      ],
    };
    expect(verifiedFromText(raw, text, "pets.dk").map((r) => r.name)).toEqual(["Sara"]);
    expect(verifiedFromText("nonsense", text, "pets.dk")).toEqual([]);
  });

  it("shows 4–5 star reviews but counts every rating in the average when the page has no summary", () => {
    const items = [5, 5, 4, 2, 1].map((rating, i) => ({ name: `B${i}`, country: "", rating, text: long(`Review ${i}`), date: "", images: [], source: "Amazon" }));
    const r = pageReviewsAsSupplier([{ items }])!;
    expect(r).toMatchObject({ source: "page", average: 3.4, total: 5, from: "Amazon", stars: [2, 1, 0, 1, 1] });
    expect(r.items.map((i) => i.rating)).toEqual([5, 5, 4]);
    expect(pageReviewsAsSupplier([{ items: [] }])).toBeNull();
  });

  it("merges AliExpress and other pages, each review keeping its source", () => {
    const ali: SupplierReviews = {
      source: "aliexpress", average: 4.8, total: 100, stars: [80, 20, 0, 0, 0], listings: 1,
      items: [{ name: "A", country: "DE", rating: 5, text: long("From Ali"), date: "", images: [] }],
    };
    const page = pageReviewsAsSupplier([{ average: 4.4, total: 50, items: [{ name: "B", country: "", rating: 4, text: long("From Amazon"), date: "", images: [], source: "Amazon" }] }]);
    const m = mergeReviews(ali, page)!;
    expect(m).toMatchObject({ source: "page", total: 150, average: 4.7, stars: [] });
    expect(m.items.map((i) => i.source)).toEqual(["AliExpress", "Amazon"]);
    expect(m.from).toBe("AliExpress, Amazon");
    expect(mergeReviews(ali, null)).toBe(ali);
  });
});
