import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { internal, api } from "./_generated/api";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

describe("template samples", () => {
  it("keeps one example page per template and shows it to signed-in users only", async () => {
    const t = convexTest(schema, modules);
    await t.mutation(internal.templateSamples.save, { templateId: "proof-listicle", html: "<h1>A</h1>" });
    await t.mutation(internal.templateSamples.save, { templateId: "proof-listicle", html: "<h1>B</h1>", credits: [{ photographer: "P", photographerUrl: "https://p.x", pexelsUrl: "https://pexels.com/x" }] });
    const me = t.withIdentity({ subject: "u1|s" });
    expect(await me.query(api.templateSamples.ids, {})).toEqual(["proof-listicle"]);
    expect(await me.query(api.templateSamples.get, { templateId: "proof-listicle" })).toEqual({ html: "<h1>B</h1>", credits: [{ photographer: "P", photographerUrl: "https://p.x" }] });
    expect(await me.query(api.templateSamples.get, { templateId: "other" })).toBeNull();
    expect(await t.query(api.templateSamples.ids, {})).toEqual([]);
    await expect(t.query(api.templateSamples.get, { templateId: "proof-listicle" })).rejects.toThrow();
  });
});
