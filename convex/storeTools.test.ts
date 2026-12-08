/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, describe, expect, it, vi } from "vitest";
import schema from "./schema";
import { api } from "./_generated/api";
import { THEME_FILES } from "./lib/themeFiles.generated";

const modules = import.meta.glob("./**/*.ts");
const THEME = "gid://shopify/OnlineStoreTheme/77";
const json = (data: unknown) => new Response(JSON.stringify(data), { status: 200, headers: { "content-type": "application/json" } });

// A fake store: our theme's files (an older announcement bar, to see the code update), and the calls made.
function stubShopify() {
  const files: Record<string, string> = {
    ...THEME_FILES,
    "sections/announcement-bar.liquid": "{% schema %}{\"name\":\"Announcement bar\",\"settings\":[{\"type\":\"text\",\"id\":\"text\"}]}{% endschema %}",
  };
  const calls: { query: string; variables: Record<string, unknown> }[] = [];
  let nextId = 1;
  vi.stubGlobal("fetch", async (_url: unknown, init?: { body?: string }) => {
    const { query, variables = {} } = JSON.parse(init?.body ?? "{}") as { query: string; variables?: Record<string, unknown> };
    calls.push({ query, variables });
    if (query.includes("theme(id")) {
      const names = variables.files as string[];
      return json({ data: { theme: { id: THEME, name: "AdSpy", role: "MAIN", files: { nodes: names.filter((n) => n in files).map((filename) => ({ filename, body: { content: files[filename] } })) } } } });
    }
    if (query.includes("themeFilesUpsert")) {
      for (const f of variables.files as { filename: string; body: { value: string } }[]) files[f.filename] = f.body.value;
      return json({ data: { themeFilesUpsert: { upsertedThemeFiles: [], userErrors: [] } } });
    }
    if (query.includes("discountAutomaticBasicCreate")) return json({ data: { discountAutomaticBasicCreate: { automaticDiscountNode: { id: `gid://shopify/DiscountAutomaticNode/${nextId++}` }, userErrors: [] } } });
    if (query.includes("discountAutomaticBxgyCreate")) return json({ data: { discountAutomaticBxgyCreate: { automaticDiscountNode: { id: "gid://shopify/DiscountAutomaticNode/gift" }, userErrors: [] } } });
    if (query.includes("discountAutomaticDelete")) return json({ data: { discountAutomaticDelete: { deletedAutomaticDiscountId: variables.id, userErrors: [] } } });
    if (query.includes("productByIdentifier")) return json({ data: { productByIdentifier: { id: `gid://shopify/Product/${variables.h}` } } });
    if (query.includes("status:active")) return json({ data: { products: { nodes: [{ id: "gid://shopify/Product/pillow", handle: "pillow" }, { id: "gid://shopify/Product/case", handle: "case" }] } } });
    return json({ data: {} });
  });
  return { files, calls };
}

async function setup() {
  const t = convexTest(schema, modules);
  await t.run(async (ctx) => {
    const userId = await ctx.db.insert("users", { tokenIdentifier: "u1", role: "user" });
    await ctx.db.insert("shopifyConnections", { userId, shopDomain: "my-store.myshopify.com", shopName: "My Store", accessToken: "shpat_plain", connectedAt: "2026-10-01T00:00:00Z" });
  });
  return { t, me: t.withIdentity({ subject: "u1|s" }) };
}

afterEach(() => vi.unstubAllGlobals());

describe("store tools", () => {
  it("saves a banner, bringing an older theme's code up to date first", async () => {
    const { me } = await setup();
    const { files } = stubShopify();
    const r = await me.action(api.storeTools.save, { themeId: THEME, module: "banner", value: { enabled: true, text: "Black Friday", background: "#000000", color: "#ffffff", starts: "2026-11-27", ends: "2026-11-30" } });
    expect(r.message).toMatch(/Banner saved.*code was updated/);
    expect(files["sections/announcement-bar.liquid"]).toBe(THEME_FILES["sections/announcement-bar.liquid"]);
    const group = JSON.parse(files["sections/header-group.json"]);
    const bar = Object.values(group.sections as Record<string, { type: string; settings: Record<string, unknown> }>).find((s) => s.type === "announcement-bar")!;
    expect(bar.settings).toMatchObject({ text: "Black Friday", color_bg: "#000000", starts: "2026-11-27", ends: "2026-11-30" });
  });

  it("makes one discount per bundle deal and replaces them on the next save", async () => {
    const { me } = await setup();
    const { files, calls } = stubShopify();
    const value = { enabled: true, heading: "", tiers: [{ qty: 1, off: 0 }, { qty: 2, off: 15 }, { qty: 3, off: 25 }] };
    await me.action(api.storeTools.save, { themeId: THEME, module: "bundles", value });
    const created = calls.filter((c) => c.query.includes("discountAutomaticBasicCreate")).map((c) => c.variables.d as { title: string; minimumRequirement: unknown });
    expect(created.map((d) => d.title)).toEqual(["Buy 2, save 15%", "Buy 3, save 25%"]);
    expect(JSON.stringify(JSON.parse(files["templates/product.json"]))).toContain('"tier3_off":25');
    await me.action(api.storeTools.save, { themeId: THEME, module: "bundles", value: { ...value, enabled: false } });
    expect(calls.filter((c) => c.query.includes("discountAutomaticDelete")).map((c) => c.variables.id)).toEqual(["gid://shopify/DiscountAutomaticNode/1", "gid://shopify/DiscountAutomaticNode/2"]);
  });

  it("makes the free gift a buy-X-get-the-gift discount on the other products", async () => {
    const { me } = await setup();
    const { calls, files } = stubShopify();
    const r = await me.action(api.storeTools.save, { themeId: THEME, module: "gift", value: { enabled: true, productHandle: "case", minQty: 2, title: "Free travel case", text: "" } });
    expect(r.message).toContain("with 2 or more");
    const d = calls.find((c) => c.query.includes("discountAutomaticBxgyCreate"))!.variables.d as Record<string, { items: { products: { productsToAdd: string[] } } }>;
    expect(d.customerBuys.items.products.productsToAdd).toEqual(["gid://shopify/Product/pillow"]);
    expect(d.customerGets.items.products.productsToAdd).toEqual(["gid://shopify/Product/case"]);
    expect(files["templates/product.json"]).toContain('"product": "case"');
  });

  it("needs a connected store", async () => {
    const t = convexTest(schema, modules);
    await t.run((ctx) => ctx.db.insert("users", { tokenIdentifier: "u2", role: "user" }));
    await expect(t.withIdentity({ subject: "u2|s" }).action(api.storeTools.themes, {})).rejects.toThrow(/Connect your Shopify store/);
  });
});
