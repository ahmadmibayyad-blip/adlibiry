import { describe, expect, it } from "vitest";
import { MAX_PAGE_PRODUCTS, productsBrief, type PageProduct } from "./screenPage";

const product = (n: number): PageProduct => ({ title: `Product ${n}`, url: `https://shop.test/products/${n}`, images: [], price: { amount: n, currency: "EUR" } });

describe("landing page products", () => {
  it("takes up to 10 products, in order", () => {
    expect(MAX_PAGE_PRODUCTS).toBe(10);
    const brief = productsBrief(Array.from({ length: 12 }, (_, i) => product(i + 1)));
    expect(brief).toContain("10. Product 10");
    expect(brief).not.toContain("11. Product 11");
    expect(brief.indexOf("1. Product 1 |")).toBeLessThan(brief.indexOf("2. Product 2"));
  });

  it("says nothing without products", () => {
    expect(productsBrief([])).toBe("");
  });
});
