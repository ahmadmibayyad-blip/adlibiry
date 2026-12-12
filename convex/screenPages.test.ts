/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, describe, expect, it, vi } from "vitest";
import schema from "./schema";
import { api } from "./_generated/api";
import { settle } from "./lib/settle";

const modules = import.meta.glob("./**/*.ts");
const shot = [{ data: Buffer.from("fake jpeg").toString("base64"), mediaType: "image/jpeg" }];
const page = (h1: string) => `<!DOCTYPE html><html><head><title>${h1}</title><script src="https://cdn.tailwindcss.com"></script></head><body><h1>${h1}</h1>${"<p>Soft cotton cover.</p>".repeat(10)}</body></html>`;

// Fake Claude: answers each request with the next text, and keeps what was asked.
function stubClaude(answers: string[]) {
  const asked: { system?: string; messages: { content: { type: string; text?: string; source?: { data: string } }[] }[] }[] = [];
  vi.stubGlobal("fetch", async (_url: unknown, init: { body: string }) => {
    asked.push(JSON.parse(init.body));
    return new Response(
      JSON.stringify({
        id: "msg_1", type: "message", role: "assistant", model: "claude-opus-5-5",
        content: [{ type: "text", text: answers.shift() ?? "" }],
        stop_reason: "end_turn", stop_sequence: null, usage: { input_tokens: 10, output_tokens: 10 },
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  });
  return asked;
}

async function setup(user: Record<string, unknown> = {}) {
  process.env.ANTHROPIC_API_KEY = "test";
  const t = convexTest(schema, modules);
  await t.run(async (ctx) => {
    await ctx.db.insert("users", { tokenIdentifier: "u1", role: "user", ...user });
    await ctx.db.insert("users", { tokenIdentifier: "u2", role: "user" });
  });
  return { t, me: t.withIdentity({ subject: "u1|s" }), other: t.withIdentity({ subject: "u2|s" }) };
}

afterEach(() => vi.unstubAllGlobals());

describe("screenshot to page", () => {
  it("makes a page from the screenshot, changes it on request and undoes the change", async () => {
    const { t, me, other } = await setup({ role: "admin" });
    const asked = stubClaude(["Here you go:\n```html\n" + page("Dream Pillow") + "\n```", page("Dream Pillow, green")]);
    const { id } = await me.action(api.screenPagesAi.create, { images: shot, notes: "Write it in Danish" });
    expect((await me.query(api.screenPages.get, { id }))?.status).toBe("making");
    await settle(t);
    const made = await me.query(api.screenPages.get, { id });
    expect(made).toMatchObject({ status: "ready", title: "Dream Pillow", canUndo: false });
    expect(made?.html).toBe(page("Dream Pillow"));
    expect(made?.imageUrls).toHaveLength(1);
    // The screenshot and the notes went to Claude.
    expect(asked[0].messages[0].content[0]).toMatchObject({ type: "image", source: { data: shot[0].data } });
    expect(asked[0].messages[0].content[1].text).toContain("Write it in Danish");
    expect(await other.query(api.screenPages.get, { id })).toBeNull(); // someone else's page

    await me.action(api.screenPagesAi.edit, { id, change: "Make the buttons green" });
    await settle(t);
    const changed = await me.query(api.screenPages.get, { id });
    expect(changed).toMatchObject({ status: "ready", title: "Dream Pillow", lastChange: "Make the buttons green", canUndo: true });
    expect(changed?.html).toContain("Dream Pillow, green");
    expect(asked[1].messages[0].content[1].text).toContain(page("Dream Pillow")); // the current page went with the change

    await me.mutation(api.screenPages.undo, { id });
    expect((await me.query(api.screenPages.get, { id }))?.html).toBe(page("Dream Pillow"));

    const list = await me.query(api.screenPages.mine, {});
    expect(list).toMatchObject({ used: 2, limit: 200, pages: [{ _id: id, title: "Dream Pillow", status: "ready" }] });
    await me.mutation(api.screenPages.remove, { id });
    expect(await me.query(api.screenPages.get, { id })).toBeNull();
  });

  it("builds the page with the user's products: names, prices, photos and links", async () => {
    const { t, me } = await setup({ role: "admin" });
    const [mine, theirs] = await t.run(async (ctx) => {
      const users = await ctx.db.query("users").collect();
      const product = (userId: (typeof users)[number]["_id"], title: string) =>
        ctx.db.insert("importedProducts", { userId, url: `https://mystore.com/products/${title.toLowerCase()}`, source: "shopify", title, description: "", category: "Other",
          imageUrl: `https://cdn.shopify.com/${title}.jpg`, images: [`https://cdn.shopify.com/${title}-2.jpg`], shownPrice: { amount: 349, currency: "DKK" }, createdAt: "2026-10-16" });
      return [await product(users[0]._id, "Pillow"), await product(users[1]._id, "Secret")];
    });
    const asked = stubClaude([page("Pillow page")]);
    const { id } = await me.action(api.screenPagesAi.create, { images: shot, productIds: [mine, theirs, mine] });
    await settle(t);
    const prompt = String(asked[0].messages[0].content[1].text);
    expect(prompt).toContain("The page sells this product instead of the screenshot's:");
    expect(prompt).toContain("1. Pillow | price 349.00 DKK | photos: https://cdn.shopify.com/Pillow.jpg https://cdn.shopify.com/Pillow-2.jpg | link: https://mystore.com/products/pillow");
    expect(prompt).not.toContain("Secret"); // someone else's product is left out
    expect((await me.query(api.screenPages.get, { id }))?.products).toEqual([{ title: "Pillow", imageUrl: "https://cdn.shopify.com/Pillow.jpg", url: "https://mystore.com/products/pillow" }]);
  });

  it("writes a sales page from a product link alone, without a screenshot, and changes it", async () => {
    const { t, me } = await setup({ role: "admin" });
    const product = await t.run(async (ctx) => {
      const user = (await ctx.db.query("users").collect())[0];
      return ctx.db.insert("importedProducts", { userId: user._id, url: "https://mystore.com/products/pillow", source: "shopify", title: "Pillow", description: "",
        category: "Other", imageUrl: "https://cdn.shopify.com/Pillow.jpg", images: [], shownPrice: { amount: 349, currency: "DKK" }, createdAt: "2026-12-08" });
    });
    await expect(me.action(api.screenPagesAi.write, { kind: "poster", productIds: [product] })).rejects.toThrow(/page type/);
    await expect(me.action(api.screenPagesAi.write, { kind: "listicle", productIds: [] })).rejects.toThrow(/product/);
    const asked = stubClaude([page("5 reasons to sleep on Pillow"), page("5 reasons, in Danish")]);
    const { id } = await me.action(api.screenPagesAi.write, { kind: "listicle", productIds: [product], notes: "Write it in Danish" });
    await settle(t);
    const made = await me.query(api.screenPages.get, { id });
    expect(made).toMatchObject({ status: "ready", title: "5 reasons to sleep on Pillow", kind: "listicle", imageUrls: [] });
    expect(asked[0].system).toContain("copywriter");
    expect(asked[0].messages[0].content).toHaveLength(1); // text only, no screenshot
    const prompt = String(asked[0].messages[0].content[0].text);
    expect(prompt).toContain("Make a listicle page.");
    expect(prompt).toContain("The page sells this product:");
    expect(prompt).not.toContain("screenshot");
    expect(prompt).toContain("Write it in Danish");

    await me.action(api.screenPagesAi.edit, { id, change: "Shorter intro" });
    await settle(t);
    expect(await me.query(api.screenPages.get, { id })).toMatchObject({ status: "ready", lastChange: "Shorter intro" });
    expect(String(asked[1].messages[0].content[0].text)).toContain("This is the page you built:");
  });

  it("builds a sales page on a template, and refuses a template of another page type", async () => {
    const { t, me } = await setup({ role: "admin" });
    const product = await t.run(async (ctx) => {
      const user = (await ctx.db.query("users").collect())[0];
      return ctx.db.insert("importedProducts", { userId: user._id, url: "https://mystore.com/products/mat", source: "shopify", title: "Mat", description: "",
        category: "Other", imageUrl: "https://cdn.shopify.com/Mat.jpg", images: [], createdAt: "2026-12-08" });
    });
    await expect(me.action(api.screenPagesAi.write, { kind: "listicle", productIds: [product], template: "film-homepage" })).rejects.toThrow(/template/);
    const asked = stubClaude([page("Mat home")]);
    const { id } = await me.action(api.screenPagesAi.write, { kind: "homepage", productIds: [product], template: "film-homepage" });
    await settle(t);
    expect(await me.query(api.screenPages.get, { id })).toMatchObject({ status: "ready", kind: "homepage", template: "film-homepage" });
    const prompt = String(asked[0].messages[0].content[0].text);
    expect(prompt).toContain("Make a homepage.");
    expect(prompt).toContain("2. Film-still hero with a button");
  });

  it("quotes the real reviews from the reviews box word for word, with their source", async () => {
    const { t, me } = await setup({ role: "admin" });
    const product = await t.run(async (ctx) => {
      const user = (await ctx.db.query("users").collect())[0];
      return ctx.db.insert("importedProducts", { userId: user._id, url: "https://mystore.com/products/pillow", source: "shopify", title: "Pillow", description: "",
        category: "Other", imageUrl: "https://cdn.shopify.com/Pillow.jpg", images: [], createdAt: "2026-12-08" });
    });
    const review = "Sleeping so much better with this pillow, my neck feels great now.";
    const amazon = `<html><head><script type="application/ld+json">${JSON.stringify({
      "@type": "Product",
      aggregateRating: { ratingValue: 4.5, reviewCount: 1200 },
      review: [1, 2, 3].map((n) => ({ author: { name: `Buyer ${n}` }, reviewRating: { ratingValue: 5 }, reviewBody: `${review} (${n})` })),
    })}</script></head><body>${"<p>Product details.</p>".repeat(50)}</body></html>`;
    const asked: { messages: { content: { text?: string }[] }[] }[] = [];
    vi.stubGlobal("fetch", async (url: unknown, init?: { body?: string }) => {
      if (String(url).includes("amazon.de")) return new Response(amazon, { status: 200, headers: { "content-type": "text/html" } });
      asked.push(JSON.parse(init?.body ?? "{}"));
      return new Response(
        JSON.stringify({ id: "m", type: "message", role: "assistant", model: "claude-opus-5-5", content: [{ type: "text", text: page("Pillow") }], stop_reason: "end_turn", stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    });
    await me.action(api.screenPagesAi.write, { kind: "sales", productIds: [product], reviewsUrl: "https://www.amazon.de/dp/B0TEST\nnot a link" });
    await settle(t);
    const prompt = String(asked[0].messages[0].content[0].text);
    expect(prompt).toContain("word for word");
    expect(prompt).toContain(`5★ | Buyer 1 | source: Amazon | ${review} (1)`);
    expect(prompt).toContain("4.5 out of 5 from 1200 reviews on Amazon");
  });

  it("saves why a page failed and keeps the page when a change fails", async () => {
    const { t, me } = await setup({ role: "admin" });
    stubClaude(["Sorry, I can't build that.", page("Second try"), "no html"]);
    const first = await me.action(api.screenPagesAi.create, { images: shot });
    await settle(t);
    expect(await me.query(api.screenPages.get, { id: first.id })).toMatchObject({ status: "failed", error: expect.stringContaining("didn't return a page") });

    const second = await me.action(api.screenPagesAi.create, { images: shot });
    await settle(t);
    await me.action(api.screenPagesAi.edit, { id: second.id, change: "Bigger heading" });
    await settle(t);
    const kept = await me.query(api.screenPages.get, { id: second.id });
    expect(kept).toMatchObject({ status: "ready", error: expect.stringContaining("didn't return a page"), canUndo: false });
    expect(kept?.html).toBe(page("Second try"));
  });

  it("shows a build that never finished as failed, and lets a stuck change be tried again", async () => {
    const { t, me } = await setup();
    const old = Date.now() - 16 * 60_000;
    const [fresh, changed] = await t.run(async (ctx) => {
      const userId = (await ctx.db.query("users").first())!._id;
      const imageIds = [await ctx.storage.store(new Blob(["fake jpeg"], { type: "image/jpeg" }))];
      const base = { userId, imageIds, title: "New page", status: "making" as const, createdAt: old, updatedAt: old };
      return [await ctx.db.insert("screenPages", base), await ctx.db.insert("screenPages", { ...base, html: page("Kept"), pending: "Bigger heading" })];
    });
    expect(await me.query(api.screenPages.get, { id: fresh })).toMatchObject({ status: "failed", error: expect.stringContaining("took too long") });
    const kept = await me.query(api.screenPages.get, { id: changed });
    expect(kept).toMatchObject({ status: "ready", html: page("Kept") });
    expect(kept?.pending).toBeUndefined();
    expect((await me.query(api.screenPages.mine, {}))?.pages.map((p) => p.status)).toEqual(["ready", "failed"]);

    stubClaude([page("Changed")]);
    await me.action(api.screenPagesAi.edit, { id: changed, change: "Bigger heading" });
    await settle(t);
    expect(await me.query(api.screenPages.get, { id: changed })).toMatchObject({ status: "ready", html: page("Changed") });
  });

  it("limits free accounts to two pages a day and checks the screenshot", async () => {
    const { t, me } = await setup();
    stubClaude([page("One"), page("Two")]);
    await expect(me.action(api.screenPagesAi.create, { images: [{ data: "aGk=", mediaType: "image/gif" }] })).rejects.toThrow(/JPG, PNG or WebP/);
    await me.action(api.screenPagesAi.create, { images: shot });
    await me.action(api.screenPagesAi.create, { images: shot });
    await settle(t);
    await expect(me.action(api.screenPagesAi.create, { images: shot })).rejects.toThrow(/Upgrade to Pro for 30 a day/);
    expect(await me.query(api.screenPages.mine, {})).toMatchObject({ used: 2, limit: 2 });
  });
});

describe("match a screenshot (Launch)", () => {
  it("reads the store's look from the screenshot", async () => {
    const { me } = await setup();
    stubClaude([JSON.stringify({ isPage: true, accent: "#E4572E", background: "#FFFDF8", surface: null, text: "#1d1d1d", roundness: "round", uppercase: false, heroLayout: "center", headingFont: "playfair display", bodyFont: "Comic Sans" })]);
    const r = await me.action(api.screenshotLook.read, { images: shot });
    expect(r.look).toMatchObject({ accent: "#e4572e", background: "#fffdf8", text: "#1d1d1d", roundness: "round", heroLayout: "center", headingFont: "Playfair Display" });
    expect(r.look?.bodyFont).toBeUndefined();
    expect(r.look?.changed.length).toBeGreaterThan(0);
  });

  it("says so when the picture isn't a web page", async () => {
    const { me } = await setup();
    stubClaude([JSON.stringify({ isPage: false, accent: null, background: null, surface: null, text: null, roundness: null, uppercase: null, heroLayout: null, headingFont: null, bodyFont: null })]);
    expect(await me.action(api.screenshotLook.read, { images: shot })).toEqual({ look: null, message: expect.stringContaining("doesn't look like a web page") });
  });
});

describe("screenshot from a link", () => {
  const png = Buffer.from("\x89PNG fake image bytes", "binary");
  function stubApify(calls: { url: string; body?: unknown; auth?: string | null }[], { fail = false } = {}) {
    vi.stubGlobal("fetch", async (u: string | URL | Request, init?: RequestInit) => {
      const url = String(u instanceof Request ? u.url : u);
      calls.push({ url, body: init?.body ? JSON.parse(String(init.body)) : undefined, auth: new Headers(init?.headers).get("authorization") });
      if (url.includes("/acts/apify~screenshot-url/run-sync-get-dataset-items")) {
        if (fail) return new Response(JSON.stringify({ error: { message: "Monthly usage hard limit exceeded" } }), { status: 402 });
        return Response.json([{ url: "https://store.com/", screenshotUrl: "https://api.apify.com/v2/key-value-stores/s1/records/shot?signature=x" }]);
      }
      if (url.startsWith("https://api.apify.com/v2/key-value-stores/s1/records/shot")) return new Response(png, { headers: { "content-type": "image/png" } });
      return new Response("", { status: 404 });
    });
  }

  it("takes a full-page screenshot of the page with Apify and sends it back", async () => {
    process.env.APIFY_TOKEN = "apify_test";
    const { me } = await setup();
    const calls: { url: string; body?: unknown; auth?: string | null }[] = [];
    stubApify(calls);
    const r = await me.action(api.pageShots.take, { url: "www.store.com/products/pillow" });
    expect(r).toEqual({ data: png.toString("base64"), mediaType: "image/png", host: "store.com" });
    expect(calls[0].url).toContain("token=apify_test");
    expect(calls[0].body).toMatchObject({ urls: [{ url: "https://www.store.com/products/pillow" }], viewportWidth: 1280, scrollToBottom: true, waitUntil: "domcontentloaded" });
    expect(calls[1].auth).toBe("Bearer apify_test");
    await expect(me.action(api.pageShots.take, { url: "http://localhost:3000" })).rejects.toThrow(/full address/);
  });

  it("limits free accounts and explains when Apify is out of credit", async () => {
    process.env.APIFY_TOKEN = "apify_test";
    const { me } = await setup();
    stubApify([], { fail: true });
    await expect(me.action(api.pageShots.take, { url: "https://store.com" })).rejects.toThrow(/used this month's credit/);
    for (let i = 0; i < 3; i++) await me.action(api.pageShots.take, { url: "https://store.com" }).catch(() => {});
    await expect(me.action(api.pageShots.take, { url: "https://store.com" })).rejects.toThrow(/taken 4 screenshots from links today/);
  });
});

describe("publish to Shopify", () => {
  type Call = { query: string; variables: Record<string, unknown> };
  const landingPage = `<!doctype html><html><head><title>Dream Pillow</title><script src="https://cdn.tailwindcss.com"></script></head><body>
<header><a href="#">Logo</a><nav><a href="#">Kudder</a><a href="#">Om os</a><a href="https://instagram.com/x">IG</a><a href="#" aria-label="Kurv"><svg></svg></a></nav></header>
<main><h1>Dream Pillow</h1>${"<p>Soft cotton cover.</p>".repeat(10)}<a href="#" class="btn">Køb nu</a></main></body></html>`;

  function stubShopify(calls: Call[], opts: { files?: Record<string, string>; refuse?: boolean; body?: string } = {}) {
    const files: Record<string, string> = { "templates/index.json": '{"sections":{"hero":{"type":"image-banner"}},"order":["hero"]}', ...(opts.files ?? {}) };
    vi.stubGlobal("fetch", async (u: string | URL | Request, init?: RequestInit) => {
      const url = String(u instanceof Request ? u.url : u);
      if (url.includes("anthropic.com")) {
        // The AI's picks: the logo, the menu's pillows link, the cart, the product; "Om os" gets a path the store doesn't have.
        const links = [{ i: 0, url: "/" }, { i: 1, url: "/collections/puder" }, { i: 2, url: "/pages/made-up" }, { i: 4, url: "/cart" }, { i: 5, url: "/products/dream-pillow" }];
        return Response.json({ id: "m", type: "message", role: "assistant", model: "claude-opus-5-5", stop_reason: "end_turn", stop_sequence: null,
          content: [{ type: "text", text: JSON.stringify({ links }) }], usage: { input_tokens: 1, output_tokens: 1 } });
      }
      if (!url.includes("my-store.myshopify.com/admin/api/")) return new Response("", { status: 404 });
      const { query, variables } = JSON.parse(String(init?.body));
      calls.push({ query, variables });
      if (query.includes("MainTheme")) {
        const nodes = (variables.files as string[]).filter((f) => files[f] !== undefined).map((f) => ({ filename: f, body: { content: files[f] } }));
        return Response.json({ data: { shop: { myshopifyDomain: "my-store.myshopify.com", primaryDomain: { url: "https://mystore.com", host: "mystore.com" } }, themes: { nodes: [{ id: "gid://shopify/OnlineStoreTheme/7", name: "Dawn", files: { nodes } }] } } });
      }
      if (query.includes("themeFilesUpsert")) {
        if (opts.refuse) return Response.json({ errors: [{ message: "Access denied for themeFilesUpsert field. Required access: write_themes access scope. Also: requires an exemption" }] });
        const written = variables.files as { filename: string; body: { value: string } }[];
        for (const f of written) files[f.filename] = f.body.value;
        return Response.json({ data: { themeFilesUpsert: { upsertedThemeFiles: written.map((f) => ({ filename: f.filename })), userErrors: [] } } });
      }
      if (query.includes("menus(")) {
        return Response.json({ data: {
          menus: { nodes: [{ handle: "main-menu", items: [{ title: "Puder", url: "https://mystore.com/collections/puder", items: [] }, { title: "Instagram", url: "https://instagram.com/x" }] }] },
          collections: { nodes: [{ title: "Puder", handle: "puder" }] }, pages: { nodes: [{ title: "Om os", handle: "om-os" }] }, products: { nodes: [{ title: "Dream Pillow", handle: "dream-pillow" }] },
        } });
      }
      if (query.includes("pageCreate")) return Response.json({ data: { pageCreate: { page: { id: "gid://shopify/Page/55", handle: "dream-pillow" }, userErrors: [] } } });
      if (query.includes("pageUpdate")) return Response.json({ data: { pageUpdate: { page: { id: "gid://shopify/Page/55", handle: "dream-pillow" }, userErrors: [] } } });
      if (query.includes("PageBody")) return Response.json({ data: { page: { body: opts.body ?? landingPage } } });
      return Response.json({ errors: [{ message: "unexpected" }] });
    });
    return files;
  }

  async function readyPage(store = true) {
    const s = await setup();
    const id = await s.t.run(async (ctx) => {
      const user = await ctx.db.query("users").withIndex("by_token", (q) => q.eq("tokenIdentifier", "u1")).unique();
      if (store) await ctx.db.insert("shopifyConnections", { userId: user!._id, shopDomain: "my-store.myshopify.com", shopName: "My Store", accessToken: "shpat_plain", connectedAt: "2026-10-01T00:00:00Z" });
      return ctx.db.insert("screenPages", { userId: user!._id, title: "Dream Pillow", imageIds: [], html: landingPage, status: "ready", createdAt: 1, updatedAt: 1 });
    });
    return { ...s, id };
  }

  it("adds the landing files, links the menu bar and buttons to the store, and updates the same page next time", async () => {
    const { me, id } = await readyPage();
    const calls: Call[] = [];
    const files = stubShopify(calls);
    const r = await me.action(api.screenPagesShopify.publish, { id });
    expect(r).toEqual({ url: "https://mystore.com/pages/dream-pillow", adminUrl: "https://my-store.myshopify.com/admin/pages/55", updated: false, home: false, linked: 4 });
    expect(files["templates/page.adspy-landing.liquid"]).toContain("{%- layout 'adspy-landing' -%}");
    expect(files["layout/adspy-landing.liquid"]).toContain("{{ content_for_header }}"); // Shopify's analytics and pixels
    const body = String((calls.find((c) => c.query.includes("pageCreate"))!.variables.page as { body: string }).body);
    expect(body.startsWith("<!DOCTYPE html>\n<html>")).toBe(true);
    expect(body).toContain('<a href="/">Logo</a>');
    expect(body).toContain('<a href="/collections/puder">Kudder</a>');
    expect(body).toContain('<a href="#">Om os</a>'); // a path the store doesn't have stays as it was
    expect(body).toContain('<a href="https://instagram.com/x">IG</a>');
    expect(body).toContain('<a href="/cart" aria-label="Kurv">');
    expect(body).toContain('<a href="/products/dream-pillow" class="btn">Køb nu</a>');
    const saved = await me.query(api.screenPages.get, { id });
    expect(saved).toMatchObject({ lastChange: "Linked the menu and buttons to your store", canUndo: true, shopify: { url: "https://mystore.com/pages/dream-pillow", home: false } });
    expect(saved!.updatedAt).toBeLessThanOrEqual(saved!.shopify!.publishedAt); // not "changed since"

    calls.length = 0;
    expect(await me.action(api.screenPagesShopify.publish, { id })).toMatchObject({ updated: true });
    expect(calls.some((c) => c.query.includes("themeFilesUpsert") || c.query.includes("pageCreate"))).toBe(false); // files already there
  });

  it("makes it the home page, keeps the theme's own, and restores it", async () => {
    const { me, id } = await readyPage();
    const files = stubShopify([]);
    const own = files["templates/index.json"];
    const r = await me.action(api.screenPagesShopify.publish, { id, asHome: true });
    expect(r).toMatchObject({ url: "https://mystore.com/", home: true });
    expect(JSON.parse(files["templates/index.json"])).toEqual({ layout: "adspy-landing", sections: { main: { type: "adspy-landing-home", settings: { page: "dream-pillow" } } }, order: ["main"] });
    // Again as home: the backup stays the theme's own, not the landing page's.
    await me.action(api.screenPagesShopify.publish, { id, asHome: true });
    await me.action(api.screenPagesShopify.restoreHome, { id });
    expect(files["templates/index.json"]).toBe(own);
    expect((await me.query(api.screenPages.get, { id }))?.shopify?.home).toBe(false);
  });

  it("publishes a plain page without the landing layout when Shopify won't let the app write theme files, and needs a store", async () => {
    const { me, id } = await readyPage();
    const calls: Call[] = [];
    stubShopify(calls, { refuse: true });
    const r = await me.action(api.screenPagesShopify.publish, { id });
    expect(r.note).toMatch(/normal page/);
    const create = calls.find((c) => c.query.includes("pageCreate"));
    expect(JSON.stringify(create?.variables)).not.toMatch(/templateSuffix|DOCTYPE/i);

    const noStore = await readyPage(false);
    await expect(noStore.me.action(api.screenPagesShopify.publish, { id: noStore.id })).rejects.toThrow(/Connect your Shopify store/);
  });

  it("keeps the landing layout when the files were added by hand (even slightly different) and Shopify refuses writes", async () => {
    const { me, id } = await readyPage();
    const { LANDING_FILES } = await import("./lib/landingShopify");
    const byHand = Object.fromEntries(Object.entries(LANDING_FILES).map(([n, c]) => [n, c + "\n"]));
    const calls: Call[] = [];
    stubShopify(calls, { refuse: true, files: byHand });
    const r = await me.action(api.screenPagesShopify.publish, { id });
    expect(r.note).toBeUndefined();
    expect(JSON.stringify(calls.find((c) => c.query.includes("pageCreate"))?.variables)).toMatch(/templateSuffix/);
  });

  it("warns when Shopify strips the page's styling code", async () => {
    const { me, id } = await readyPage();
    stubShopify([], { body: "<h1>Dream Pillow</h1>" });
    expect((await me.action(api.screenPagesShopify.publish, { id })).note).toMatch(/removed the page's styling/);
  });
});
