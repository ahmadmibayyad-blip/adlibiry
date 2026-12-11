import { describe, expect, it } from "vitest";
import { PAGE_TEMPLATES } from "./pageTemplates";
import { DEMO_PRODUCTS, demoProduct, samplePrompt } from "./templateSamples";

describe("template sample pages", () => {
  it("writes each sample for an invented demo product of the template's category", () => {
    for (const t of PAGE_TEMPLATES) {
      expect(DEMO_PRODUCTS[t.categories[0]], t.id).toBeDefined();
      const prompt = samplePrompt(t);
      expect(prompt).toContain(demoProduct(t).title);
      expect(prompt).toContain("1. " + t.sections[0]);
      expect(prompt).toContain("SAMPLE page");
    }
  });

  it("never asks for invented reviews: placeholder cards only", () => {
    const prompt = samplePrompt(PAGE_TEMPLATES[0]);
    expect(prompt).toContain("Your real customer reviews appear here");
    expect(prompt).toContain("no invented reviews");
  });

  it("gives every template a reviews section", () => {
    for (const t of PAGE_TEMPLATES) expect(t.sections.some((s) => /review|testimonial/i.test(s)), t.id).toBe(true);
  });
});
