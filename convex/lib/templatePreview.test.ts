import { describe, expect, it } from "vitest";
import { PAGE_TEMPLATES } from "./pageTemplates";
import { PALETTES, previewBlocks, previewOf } from "./templatePreview";

describe("template previews", () => {
  it("has colours for every template", () => {
    for (const t of PAGE_TEMPLATES) expect(PALETTES[t.id], t.id).toBeDefined();
  });

  it("turns each template's sections into blocks, in order, with the buy box where the template has one", () => {
    expect(previewBlocks(["Offer bar", "Full-width hero with the headline", "Eight numbered reasons, each with a photo", "Buy box with quantity breaks", "Comparison table", "FAQ", "Black footer"])).toEqual([
      "strip",
      "hero",
      "reasons",
      "buy",
      "compare",
      "faq",
      "footer",
    ]);
    for (const t of PAGE_TEMPLATES) {
      const { blocks } = previewOf(t);
      expect(blocks).toHaveLength(t.sections.length);
      // Most sections are told apart: a template drawn as nothing but text boxes would say nothing.
      expect(blocks.filter((b) => b !== "text").length, t.id).toBeGreaterThanOrEqual(Math.ceil(t.sections.length / 2));
    }
  });
});
