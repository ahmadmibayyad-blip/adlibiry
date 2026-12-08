import { describe, expect, it } from "vitest";
import { PAGE_CATEGORIES, PAGE_TEMPLATES, templateBrief, templateById } from "./pageTemplates";
import { PAGE_KINDS, writePrompt } from "./screenPage";

describe("page templates", () => {
  it("has 17 templates with unique ids, a known type and categories", () => {
    expect(PAGE_TEMPLATES).toHaveLength(17);
    expect(new Set(PAGE_TEMPLATES.map((t) => t.id)).size).toBe(17);
    for (const t of PAGE_TEMPLATES) {
      expect(PAGE_KINDS).toContain(t.kind);
      expect(t.categories.every((c) => PAGE_CATEGORIES.includes(c))).toBe(true);
      expect(t.sections.length).toBeGreaterThanOrEqual(5);
    }
  });

  it("names no real brand", () => {
    const text = JSON.stringify(PAGE_TEMPLATES).toLowerCase();
    for (const brand of ["im8", "hike", "solawave", "ag1", "huel", "lemme", "8hours", "bloom", "curvd", "mud\\wtr", "mudwtr", "javvy", "first day", "jones road", "more nutrition", "icon amsterdam"]) {
      expect(text).not.toContain(brand);
    }
  });

  it("puts the template's sections and look into the brief, with the advertisement label for advertorials", () => {
    const t = templateById("quiz-advertorial")!;
    const prompt = writePrompt(t.kind, [{ title: "Lip tint", url: "https://s.com/p", images: [] }], undefined, undefined, templateBrief(t));
    expect(prompt).toContain("1. Advertisement label");
    expect(prompt).toContain(`Look: ${t.look}`);
    expect(prompt).toContain('"Advertisement" label');
    expect(templateById("nope")).toBeUndefined();
  });
});
