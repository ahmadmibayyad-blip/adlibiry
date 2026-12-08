"use node";

import { ConvexError, v } from "convex/values";
import { action, type ActionCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { stableToken } from "./lib/authIdentity";
import { decryptToken } from "./lib/shopifyOAuth";
import { SHOPIFY_API_VERSION } from "./lib/shopifyExport";
import { THEME_FILES } from "./lib/themeFiles.generated";
import {
  OUR_THEME_MARK,
  THEME_FILES_USED,
  applyBanner,
  applyBundles,
  applyCart,
  applyGift,
  applyUpsells,
  cleanBanner,
  cleanBundles,
  cleanGift,
  parseThemeJson,
  readBanner,
  readBundles,
  readCart,
  readGift,
  readUpsells,
  storeStats,
  themeJson,
  type Bundles,
  type CartSettings,
  type Gift,
  type Json,
  type ToolOrder,
  type Upsell,
} from "./lib/storeTools";

// Store tools (/dashboard/tools; Launch site → Tools), modeled on Sternify's modules: Banners, Cart drawer, Bundles,
// Upsells, Gifts and Analytics for a store running our AdSpy theme (its live theme, or one a Full store launch installed).
// Settings go into the theme's own JSON files (lib/storeTools.ts); Bundles and Gifts also make the Shopify automatic
// discounts that make their prices real at checkout. Image Lab is imageLab.ts.

type UserError = { field?: string[] | null; message: string };
const errorsText = (errs: UserError[] | undefined) => (errs ?? []).map((e) => e.message).join("; ");

async function gql<T = Record<string, unknown>>(shop: string, token: string, query: string, variables?: Record<string, unknown>): Promise<T> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(`https://${shop}/admin/api/${SHOPIFY_API_VERSION}/graphql.json`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": token },
      body: JSON.stringify({ query, variables }),
      signal: AbortSignal.timeout(30_000),
    });
    if (res.status === 429 || res.status >= 500) {
      await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
      continue;
    }
    if (res.status === 401 || res.status === 403) throw new ConvexError({ code: "RECONNECT", message: "Shopify refused access. Reconnect your store in Settings → Shopify." });
    const body = (await res.json().catch(() => ({}))) as { data?: T; errors?: { message: string }[] | string };
    if (!res.ok || body.errors) {
      const msg = typeof body.errors === "string" ? body.errors : (body.errors ?? []).map((e) => e.message).join("; ");
      if (/access denied|required access/i.test(msg)) {
        throw new ConvexError({ code: "ACCESS", message: "Your Shopify connection is missing a permission. Reconnect your store in Settings → Shopify and approve it." });
      }
      throw new ConvexError({ code: "SHOPIFY", message: `Shopify: ${msg || `HTTP ${res.status}`}`.slice(0, 300) });
    }
    return (body.data ?? {}) as T;
  }
  throw new ConvexError({ code: "SHOPIFY", message: "Shopify is busy right now. Please try again in a minute." });
}

type Connection = { userId: Id<"users">; store: Doc<"shopifyConnections">; launchThemes: string[]; tools: Doc<"storeTools"> | null; shop: string; token: string };

async function connection(ctx: ActionCtx): Promise<Connection> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) throw new ConvexError({ code: "UNAUTHENTICATED", message: "Please sign in first." });
  const c: { userId: Id<"users">; store: Doc<"shopifyConnections"> | null; launchThemes: string[]; tools: Doc<"storeTools"> | null } | null = await ctx.runQuery(
    internal.storeToolsData.context,
    { token: stableToken(identity) },
  );
  if (!c) throw new ConvexError({ code: "UNAUTHENTICATED", message: "Please sign in first." });
  if (!c.store) throw new ConvexError({ code: "NO_STORE", message: "Connect your Shopify store first (Settings → Shopify)." });
  const token = await decryptToken(c.store.accessToken, process.env.SHOPIFY_TOKEN_KEY?.trim());
  return { ...c, store: c.store, shop: c.store.shopDomain, token };
}

type ThemeNode = { id: string; name: string; role: string; files?: { nodes: { filename: string; body?: { content?: string } | null }[] } };

const THEMES = `{ themes(first: 30) { nodes { id name role files(filenames: ["${OUR_THEME_MARK}"], first: 1) { nodes { filename } } } } }`;
const THEME_FILES_Q = `query T($id: ID!, $files: [String!]!) {
  theme(id: $id) { id name role files(filenames: $files, first: 50) { nodes { filename body { ... on OnlineStoreThemeFileBodyText { content } } } } }
}`;
const FILES_UPSERT = `mutation U($themeId: ID!, $files: [OnlineStoreThemeFilesUpsertFileInput!]!) {
  themeFilesUpsert(themeId: $themeId, files: $files) { upsertedThemeFiles { filename } userErrors { field message } }
}`;
const PRODUCTS = `{
  shop { currencyCode }
  products(first: 100, sortKey: UPDATED_AT, reverse: true) { nodes { id title handle status featuredMedia { preview { image { url } } } } }
}`;

/** The store's themes that run our AdSpy theme: the live one first, then those its Full store launches installed. */
async function ourThemes(shop: string, token: string, launchThemes: string[]) {
  const r = await gql<{ themes?: { nodes: ThemeNode[] } }>(shop, token, THEMES);
  return (r.themes?.nodes ?? [])
    .filter((t) => (t.files?.nodes.length ?? 0) > 0 && (t.role === "MAIN" || t.role === "UNPUBLISHED" || launchThemes.includes(t.id)))
    .sort((a, b) => Number(b.role === "MAIN") - Number(a.role === "MAIN") || Number(launchThemes.includes(b.id)) - Number(launchThemes.includes(a.id)))
    .slice(0, 10)
    .map((t) => ({ id: t.id, name: t.name, live: t.role === "MAIN" }));
}

async function themeFiles(shop: string, token: string, themeId: string, files: readonly string[]) {
  const r = await gql<{ theme?: ThemeNode | null }>(shop, token, THEME_FILES_Q, { id: themeId, files });
  if (!r.theme) throw new ConvexError({ code: "NO_THEME", message: "That theme isn't in your store any more. Pick another one." });
  if (!r.theme.files?.nodes.length) throw new ConvexError({ code: "NOT_OURS", message: "Store tools work with the AdSpy theme. Launch a Full store to get it." });
  const file = (name: string) => r.theme!.files?.nodes.find((f) => f.filename === name)?.body?.content;
  return { theme: r.theme, file };
}

async function upsert(shop: string, token: string, themeId: string, files: Record<string, string>) {
  const entries = Object.entries(files);
  for (let i = 0; i < entries.length; i += 10) {
    const r = await gql<{ themeFilesUpsert?: { upsertedThemeFiles?: { filename: string }[] | null; userErrors: UserError[] } }>(shop, token, FILES_UPSERT, {
      themeId,
      files: entries.slice(i, i + 10).map(([filename, value]) => ({ filename, body: { type: "TEXT", value } })),
    });
    const errs = errorsText(r.themeFilesUpsert?.userErrors);
    if (errs) throw new ConvexError({ code: "SHOPIFY", message: `Shopify didn't save the theme: ${errs}`.slice(0, 300) });
  }
}

/** Code, not content: the theme's liquid, CSS and JS (its JSON files hold the store's own settings and texts). */
const isCode = (name: string) => !name.endsWith(".json");
const deepFill = (theirs: Json, ours: Json): Json => {
  const out: Json = { ...theirs };
  for (const [k, v] of Object.entries(ours)) {
    if (!(k in out)) out[k] = v;
    else if (v && typeof v === "object" && !Array.isArray(v) && out[k] && typeof out[k] === "object") out[k] = deepFill(out[k] as Json, v as Json);
  }
  return out;
};

/**
 * Brings an older AdSpy theme's code (liquid, CSS, JS) up to the current one when a module needs a newer setting, and
 * adds missing translations. The store's content (templates, section groups, settings) is left as it is.
 */
async function updateCode(shop: string, token: string, themeId: string, file: (name: string) => string | undefined, check: { name: string; has: string }) {
  if (file(check.name)?.includes(check.has)) return false;
  const code = Object.fromEntries(Object.entries(THEME_FILES).filter(([name]) => isCode(name)));
  await upsert(shop, token, themeId, code);
  const localeNames = Object.keys(THEME_FILES).filter((n) => n.startsWith("locales/") && !n.includes(".schema."));
  const { file: locale } = await themeFiles(shop, token, themeId, localeNames);
  const merged: Record<string, string> = {};
  for (const name of localeNames) {
    const theirs = parseThemeJson(locale(name));
    const ours = parseThemeJson(THEME_FILES[name]);
    if (!ours) continue;
    const filled = theirs ? deepFill(theirs, ours) : ours;
    if (!theirs || JSON.stringify(filled) !== JSON.stringify(theirs)) merged[name] = themeJson(filled);
  }
  if (Object.keys(merged).length) await upsert(shop, token, themeId, merged);
  return true;
}

/** The store's themes that run the AdSpy theme. */
export const themes = action({
  args: {},
  handler: async (ctx): Promise<{ shop: string; themes: { id: string; name: string; live: boolean }[] }> => {
    const c = await connection(ctx);
    return { shop: c.shop, themes: await ourThemes(c.shop, c.token, c.launchThemes) };
  },
});

export type StoreProduct = { id: string; title: string; handle: string; imageUrl: string; active: boolean };
export type ToolsState = {
  theme: { id: string; name: string; live: boolean };
  currency: string;
  banner: ReturnType<typeof readBanner>;
  cart: CartSettings;
  bundles: Bundles;
  upsells: Upsell[];
  gift: Gift;
  hasProductPage: boolean;
  products: StoreProduct[];
};
type ProductsAnswer = { shop?: { currencyCode: string }; products?: { nodes: { id: string; title: string; handle: string; status: string; featuredMedia?: { preview?: { image?: { url: string } } } | null }[] } };

/** Every module's current settings in a theme, and the store's products to pick add-ons and gifts from. */
export const load = action({
  args: { themeId: v.string() },
  handler: async (ctx, args): Promise<ToolsState> => {
    const c = await connection(ctx);
    const { theme, file } = await themeFiles(c.shop, c.token, args.themeId, [...THEME_FILES_USED, OUR_THEME_MARK]);
    const product = parseThemeJson(file("templates/product.json"));
    const p = await gql<ProductsAnswer>(c.shop, c.token, PRODUCTS);
    return {
      theme: { id: theme.id, name: theme.name, live: theme.role === "MAIN" },
      currency: p.shop?.currencyCode ?? "",
      banner: readBanner(parseThemeJson(file("sections/header-group.json"))),
      cart: readCart(parseThemeJson(file("config/settings_data.json"))),
      bundles: readBundles(product),
      upsells: readUpsells(product),
      gift: readGift(product, c.tools?.giftMinQty ?? 2),
      hasProductPage: !!product,
      products: (p.products?.nodes ?? []).map(
        (x): StoreProduct => ({ id: x.id, title: x.title, handle: x.handle, imageUrl: x.featuredMedia?.preview?.image?.url ?? "", active: x.status === "ACTIVE" }),
      ),
    };
  },
});

const DISCOUNT_DELETE = `mutation D($id: ID!) { discountAutomaticDelete(id: $id) { deletedAutomaticDiscountId userErrors { message } } }`;
const BASIC_CREATE = `mutation B($d: DiscountAutomaticBasicInput!) { discountAutomaticBasicCreate(automaticBasicDiscount: $d) { automaticDiscountNode { id } userErrors { field message } } }`;
const BXGY_CREATE = `mutation G($d: DiscountAutomaticBxgyInput!) { discountAutomaticBxgyCreate(automaticBxgyDiscount: $d) { automaticDiscountNode { id } userErrors { field message } } }`;

async function deleteDiscounts(shop: string, token: string, ids: string[]) {
  for (const id of ids) await gql(shop, token, DISCOUNT_DELETE, { id }).catch((e) => console.warn("Store tools: old discount", id, e instanceof Error ? e.message : e));
}

/** Creates an automatic discount; Shopify wants unique titles, so a number is added when the title is taken. */
async function createDiscount(shop: string, token: string, kind: "basic" | "bxgy", title: string, d: Json): Promise<{ id: string; title: string }> {
  let last = "";
  for (const t of [title, `${title} (2)`, `${title} (3)`, `${title} (${Date.now() % 1000})`].map((x) => x.slice(0, 255))) {
    const r = await gql<Record<string, { automaticDiscountNode: { id: string } | null; userErrors: UserError[] } | undefined>>(shop, token, kind === "basic" ? BASIC_CREATE : BXGY_CREATE, {
      d: { ...d, title: t, startsAt: new Date().toISOString() },
    });
    const out = r[kind === "basic" ? "discountAutomaticBasicCreate" : "discountAutomaticBxgyCreate"];
    if (out?.automaticDiscountNode) return { id: out.automaticDiscountNode.id, title: t };
    last = errorsText(out?.userErrors);
    if (!/unique|taken|already/i.test(last)) break;
  }
  throw new ConvexError({ code: "SHOPIFY", message: `Shopify didn't create the discount: ${last || "unknown error"}`.slice(0, 300) });
}

const bundleTitle = (t: { qty: number; off: number; title: string }) => (t.title ? `${t.title} · ${t.qty}+` : `Buy ${t.qty}, save ${t.off}%`);

export const save = action({
  args: { themeId: v.string(), module: v.union(v.literal("banner"), v.literal("cart"), v.literal("bundles"), v.literal("upsells"), v.literal("gift")), value: v.any() },
  handler: async (ctx, args): Promise<{ message: string }> => {
    const c = await connection(ctx);
    const { shop, token } = c;
    const { file } = await themeFiles(shop, token, args.themeId, [...THEME_FILES_USED, OUR_THEME_MARK, "sections/announcement-bar.liquid", "sections/main-product.liquid"]);
    const json = (name: string) => {
      const data = parseThemeJson(file(name));
      if (!data) throw new ConvexError({ code: "NOT_OURS", message: `The theme has no readable ${name}. Store tools work with the AdSpy theme.` });
      return data;
    };
    const productPage = () => {
      try {
        return json("templates/product.json");
      } catch {
        throw new ConvexError({ code: "NOT_OURS", message: "The theme's product page can't be edited here. Store tools work with the AdSpy theme's product page." });
      }
    };
    const withMain = (f: () => Json) => {
      try {
        return f();
      } catch (e) {
        if (e instanceof Error && e.message === "NO_PRODUCT_SECTION") throw new ConvexError({ code: "NOT_OURS", message: "The theme's product page has no AdSpy product section." });
        throw e;
      }
    };
    const updatedNote = (updated: boolean) => (updated ? " Your theme's code was updated to the latest AdSpy theme for this." : "");

    switch (args.module) {
      case "banner": {
        const banner = cleanBanner(args.value as Partial<ReturnType<typeof cleanBanner>>);
        const updated = await updateCode(shop, token, args.themeId, file, { name: "sections/announcement-bar.liquid", has: "color_bg" });
        await upsert(shop, token, args.themeId, { "sections/header-group.json": themeJson(applyBanner(json("sections/header-group.json"), banner)) });
        return { message: (banner.enabled ? "Banner saved." : "Banner turned off.") + updatedNote(updated) };
      }
      case "cart": {
        await upsert(shop, token, args.themeId, { "config/settings_data.json": themeJson(applyCart(json("config/settings_data.json"), args.value as CartSettings)) });
        return { message: "Cart drawer saved." };
      }
      case "upsells": {
        const upsells = (Array.isArray(args.value) ? (args.value as Upsell[]) : []).map((u) => ({ productHandle: String(u.productHandle ?? ""), label: String(u.label ?? "") }));
        await upsert(shop, token, args.themeId, { "templates/product.json": themeJson(withMain(() => applyUpsells(productPage(), upsells))) });
        const ids = await productIds(shop, token, upsells.map((u) => u.productHandle));
        await ctx.runMutation(internal.storeToolsData.saveTools, { userId: c.userId, shopDomain: shop, upsellProductIds: ids });
        return { message: upsells.length ? `${upsells.length} add-on${upsells.length === 1 ? "" : "s"} saved under the buy button.` : "Add-ons removed." };
      }
      case "bundles": {
        const bundles: Bundles = cleanBundles(args.value as Partial<Bundles>);
        const template = withMain(() => applyBundles(productPage(), bundles));
        // The discounts first: the cards' prices are only shown once the checkout will charge them.
        await deleteDiscounts(shop, token, c.tools?.bundleDiscountIds ?? []);
        const made: { id: string; title: string }[] = [];
        try {
          for (const t of bundles.enabled ? bundles.tiers.filter((x) => x.off > 0) : []) {
            made.push(
              await createDiscount(shop, token, "basic", bundleTitle(t), {
                customerGets: { value: { percentage: t.off / 100 }, items: { all: true } },
                minimumRequirement: { quantity: { greaterThanOrEqualToQuantity: String(t.qty) } },
                combinesWith: { orderDiscounts: false, productDiscounts: false, shippingDiscounts: true },
              }),
            );
          }
        } catch (e) {
          await deleteDiscounts(shop, token, made.map((m) => m.id));
          await ctx.runMutation(internal.storeToolsData.saveTools, { userId: c.userId, shopDomain: shop, bundleDiscountIds: [], bundleTitles: [] });
          throw e;
        }
        await ctx.runMutation(internal.storeToolsData.saveTools, { userId: c.userId, shopDomain: shop, bundleDiscountIds: made.map((m) => m.id), bundleTitles: made.map((m) => m.title) });
        await upsert(shop, token, args.themeId, { "templates/product.json": themeJson(template) });
        return {
          message: bundles.enabled
            ? `Bundle deals saved, with ${made.length} automatic discount${made.length === 1 ? "" : "s"} in Shopify (any products in the cart count toward the deal).`
            : "Bundle deals turned off and their discounts removed.",
        };
      }
      case "gift": {
        const gift: Gift = cleanGift(args.value as Partial<Gift>);
        const updated = await updateCode(shop, token, args.themeId, file, { name: "sections/main-product.liquid", has: '"label": "Gift product (optional)"' });
        const template = withMain(() => applyGift(productPage(), gift));
        await deleteDiscounts(shop, token, c.tools?.giftDiscountId ? [c.tools.giftDiscountId] : []);
        let made: { id: string; title: string } | null = null;
        if (gift.enabled) {
          const all = await gql<{ products?: { nodes: { id: string; handle: string }[] } }>(shop, token, `{ products(first: 100, query: "status:active") { nodes { id handle } } }`);
          const giftId = (await productIds(shop, token, [gift.productHandle]))[0];
          if (!giftId) throw new ConvexError({ code: "BAD_REQUEST", message: "The gift product isn't in your store." });
          const buys = (all.products?.nodes ?? []).filter((p) => p.handle !== gift.productHandle).map((p) => p.id);
          if (!buys.length) throw new ConvexError({ code: "BAD_REQUEST", message: "Your store needs another active product to give the gift with." });
          made = await createDiscount(shop, token, "bxgy", gift.title, {
            customerBuys: { value: { quantity: String(gift.minQty) }, items: { products: { productsToAdd: buys } } },
            customerGets: { value: { discountOnQuantity: { quantity: "1", effect: { percentage: 1 } } }, items: { products: { productsToAdd: [giftId] } } },
            usesPerOrderLimit: "1",
            combinesWith: { orderDiscounts: false, productDiscounts: true, shippingDiscounts: true },
          });
        }
        await ctx.runMutation(internal.storeToolsData.saveTools, {
          userId: c.userId,
          shopDomain: shop,
          giftDiscountId: made?.id ?? null,
          giftTitle: made?.title ?? null,
          giftMinQty: gift.minQty,
        });
        await upsert(shop, token, args.themeId, { "templates/product.json": themeJson(template) });
        return {
          message: (gift.enabled ? `Free gift saved: it's free in the cart with ${gift.minQty} or more items.` : "Free gift turned off and its discount removed.") + updatedNote(updated),
        };
      }
    }
  },
});

async function productIds(shop: string, token: string, handles: string[]): Promise<string[]> {
  const ids: string[] = [];
  for (const handle of handles.filter(Boolean).slice(0, 5)) {
    const r = await gql<{ productByIdentifier?: { id: string } | null }>(shop, token, `query P($h: String!) { productByIdentifier(identifier: { handle: $h }) { id } }`, { h: handle });
    if (r.productByIdentifier?.id) ids.push(r.productByIdentifier.id);
  }
  return ids;
}

const ANALYTICS = `query A($q: String!, $after: String) {
  shop { currencyCode }
  orders(first: 100, after: $after, query: $q, sortKey: CREATED_AT) {
    pageInfo { hasNextPage endCursor }
    nodes {
      cancelledAt test
      currentTotalPriceSet { shopMoney { amount } }
      discountApplications(first: 10) { nodes { ... on AutomaticDiscountApplication { title } ... on DiscountCodeApplication { code } } }
      lineItems(first: 50) { nodes { title currentQuantity product { id } discountedUnitPriceAfterAllDiscountsSet { shopMoney { amount } } } }
    }
  }
}`;
type OrderNode = {
  cancelledAt?: string | null;
  test?: boolean;
  currentTotalPriceSet?: { shopMoney?: { amount?: string } };
  discountApplications?: { nodes: { title?: string; code?: string }[] };
  lineItems?: { nodes: { title: string; currentQuantity: number; product?: { id: string } | null; discountedUnitPriceAfterAllDiscountsSet?: { shopMoney?: { amount?: string } } }[] };
};

/** The last `days` days of orders (amounts and products only, no customer fields) and what the modules did in them. */
export const analytics = action({
  args: { days: v.optional(v.number()) },
  handler: async (ctx, args): Promise<{ days: number; currency: string; capped: boolean; stats: ReturnType<typeof storeStats> }> => {
    const c = await connection(ctx);
    const days = Math.min(90, Math.max(1, Math.round(args.days ?? 30)));
    const q = `created_at:>='${new Date(Date.now() - days * 86_400_000).toISOString()}'`;
    const orders: ToolOrder[] = [];
    let currency = "";
    let after: string | null = null;
    for (let page = 0; page < 10; page++) {
      const r: { shop?: { currencyCode: string }; orders?: { pageInfo: { hasNextPage: boolean; endCursor: string | null }; nodes: OrderNode[] } } = await gql(c.shop, c.token, ANALYTICS, { q, after });
      currency = r.shop?.currencyCode ?? currency;
      for (const o of r.orders?.nodes ?? []) {
        if (o.cancelledAt || o.test) continue;
        orders.push({
          total: Number(o.currentTotalPriceSet?.shopMoney?.amount ?? 0),
          discounts: (o.discountApplications?.nodes ?? []).map((d) => d.title ?? d.code ?? "").filter(Boolean),
          items: (o.lineItems?.nodes ?? [])
            .filter((i) => i.currentQuantity > 0)
            .map((i) => ({ title: i.title, quantity: i.currentQuantity, productId: i.product?.id, unitPrice: Number(i.discountedUnitPriceAfterAllDiscountsSet?.shopMoney?.amount ?? 0) })),
        });
      }
      if (!r.orders?.pageInfo.hasNextPage) break;
      after = r.orders.pageInfo.endCursor;
    }
    return {
      days,
      currency,
      capped: orders.length >= 1000,
      stats: storeStats(orders, { bundleTitles: c.tools?.bundleTitles ?? [], giftTitle: c.tools?.giftTitle, upsellProductIds: c.tools?.upsellProductIds ?? [] }),
    };
  },
});

