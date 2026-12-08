/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, describe, expect, it, vi } from "vitest";
import schema from "./schema";
import { api } from "./_generated/api";
import { settle } from "./lib/settle";

const modules = import.meta.glob("./**/*.ts");
const png = Buffer.from("fake png").toString("base64");

async function setup(role = "admin") {
  vi.stubEnv("GEMINI_API_KEY", "test");
  const t = convexTest(schema, modules);
  const productId = await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { tokenIdentifier: "u1", role });
    return ctx.db.insert("importedProducts", { userId, url: "https://a.com/p", source: "web", title: "Silk pillowcase", description: "", category: "Home", imageUrl: "https://cdn.test/p.jpg", images: [], createdAt: "2026-12-08" });
  });
  return { t, me: t.withIdentity({ subject: "u1|s" }), productId };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("Image Lab", () => {
  it("makes photos of the product in the chosen style and keeps them", async () => {
    const { t, me, productId } = await setup();
    const prompts: string[] = [];
    vi.stubGlobal("fetch", async (url: unknown, init?: { body?: string }) => {
      if (String(url).startsWith("https://cdn.test/")) return new Response(Buffer.from("jpg"), { status: 200, headers: { "content-type": "image/jpeg" } });
      prompts.push(JSON.parse(init?.body ?? "{}").contents[0].parts.find((p: { text?: string }) => p.text).text);
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ inlineData: { mimeType: "image/png", data: png } }] } }] }), { status: 200 });
    });
    await expect(me.action(api.imageLab.make, { productId, style: "poster", count: 1 })).rejects.toThrow(/Pick a style/);
    expect(await me.action(api.imageLab.make, { productId, style: "model", count: 2, notes: "beach" })).toEqual({ count: 2 });
    await settle(t);
    const mine = await me.query(api.imageLabData.mine, {});
    expect(mine?.photos.map((p) => p.status)).toEqual(["done", "done"]);
    expect(mine?.used).toBe(2);
    expect(prompts[0]).toContain("worn or used by an adult model");
    expect(prompts[0]).toContain("beach");
  });

  it("is part of Pro: free accounts can't make photos", async () => {
    const { me, productId } = await setup("user");
    await expect(me.action(api.imageLab.make, { productId, style: "product", count: 1 })).rejects.toThrow(/part of Pro/);
  });
});
