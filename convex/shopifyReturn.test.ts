/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import schema from "./schema";
import { api } from "./_generated/api";

const modules = import.meta.glob("./**/*.ts");
const SECRET = "app_secret";
const TOKEN_KEY = btoa(String.fromCharCode(...new Uint8Array(32).fill(7)));
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

beforeEach(() => {
  vi.stubEnv("SHOPIFY_API_KEY", "client123");
  vi.stubEnv("SHOPIFY_API_SECRET", SECRET);
  vi.stubEnv("SHOPIFY_TOKEN_KEY", TOKEN_KEY);
  vi.stubEnv("CONVEX_SITE_URL", "https://x.convex.site");
  vi.stubEnv("SITE_URL", "https://app.example");
  vi.stubEnv("CLONER_URL", "https://clone.example");
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

async function sign(message: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const bytes = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message)));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

// Starts an install from `origin`, lets Shopify call back, and returns where the merchant is sent.
async function installFrom(origin: string | undefined) {
  const t = convexTest(schema, modules);
  await t.run((ctx) => ctx.db.insert("users", { tokenIdentifier: "u1", role: "user" }));
  const { url } = await t.withIdentity({ subject: "u1|s" }).mutation(api.shopifyApp.startInstall, { shop: "my-store", ...(origin ? { origin } : {}) });
  const state = new URL(url).searchParams.get("state")!;
  vi.stubGlobal("fetch", vi.fn(async (u: string) => {
    if (String(u).endsWith("/admin/oauth/access_token")) return json({ access_token: "shpat_live_token", scope: "write_products" });
    if (String(u).includes("/graphql.json")) return json({ data: { shop: { name: "My Store", currencyCode: "DKK" }, shopLocales: [{ locale: "da", primary: true }] } });
    return new Response("", { status: 404 });
  }));
  const params = new URLSearchParams({ code: "c0de", shop: "my-store.myshopify.com", state, timestamp: "1700000000" });
  params.set("hmac", await sign([...params.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => `${k}=${v}`).join("&")));
  const res = await t.fetch(`/shopify/callback?${params}`, { redirect: "manual" });
  return res.headers.get("Location");
}

describe("Shopify install returns to the site it started on", () => {
  it("goes back to the Launch site when the install started there", async () => {
    expect(await installFrom("https://clone.example")).toBe("https://clone.example/launch/shopify-callback?shopify=connected");
  });

  it("goes back to the main dashboard from the main site, or when no site is given", async () => {
    const main = "https://app.example/dashboard/launch/shopify-callback?shopify=connected";
    expect(await installFrom("https://app.example")).toBe(main);
    expect(await installFrom(undefined)).toBe(main);
  });

  it("never sends the merchant to a site that isn't ours", async () => {
    expect(await installFrom("https://evil.example")).toBe("https://app.example/dashboard/launch/shopify-callback?shopify=connected");
    expect(await installFrom("https://clone.example.evil.com")).toBe("https://app.example/dashboard/launch/shopify-callback?shopify=connected");
  });
});
