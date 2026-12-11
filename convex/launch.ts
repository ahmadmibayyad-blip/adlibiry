import { ConvexError, v, type ObjectType } from "convex/values";
import { internalMutation, internalQuery, mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { stableToken } from "./lib/authIdentity";
import { effectivePlan, tierOf } from "./lib/billing";
import { UNLIMITED, overQuota, proAllowance, type LaunchAllowance } from "./lib/launchQuota";
import { MAX_AI_PHOTOS, aiPhotosReady } from "./lib/aiPhotos";
import { suggestPrice } from "./lib/launchCopy";
import { providerOf } from "./lib/aiProvider";
import { bigBrandIn } from "./lib/productMatch";
import { getLaunchProduct, type Launchable } from "./lib/launchProduct";
import { missingStoreScopes } from "./lib/shopifyOAuth";
import { productUrl } from "./lib/productImport";
import { aliexpressId } from "./lib/supplierReviews";
import { isBaseTheme, isStoreStyle } from "./lib/storeStyles";
import type { PageMirror } from "./lib/pageMirror";
import { MAX_WISHES, cleanDesign, type DesignWishes } from "./lib/designWishes";
import { PEGGED_PER_USD } from "./lib/currency";

// ── Launch: winning product → product page (or a full store) in the user's Shopify store ──
// start() checks the plan, the monthly quota and the product, then schedules
// launchRun.run (Claude writes the page and ad kit; we publish it with the
// Admin API). Mode "store" also writes the home page, About/FAQ/Shipping/Contact
// pages and menus, and installs our storefront theme (shopify-theme/) in the
// chosen style as an unpublished theme; publishTheme() makes it the live one.
// The page shows progress from the launches row.
// Quota (lib/launchQuota.ts): Pro 5 products in total, 3 of them as full
// stores; agency plan and admins unlimited. Not on the free trial: it builds
// with paid AI, so Launch opens once the user pays.

const month = () => new Date().toISOString().slice(0, 7);

/** Units of `currency` per USD from the daily ECB rates (currency.ts) or a dollar peg; 1 for USD or an unknown currency. */
async function usdRate(ctx: QueryCtx, currency: string): Promise<number> {
  if (currency === "USD") return 1;
  const doc = await ctx.db.query("siteStats").withIndex("by_key", (q) => q.eq("key", "fxRates")).unique();
  const data = (doc?.data as { all?: Record<string, number>; rates?: Record<string, number> } | undefined) ?? {};
  const rate = data.all?.[currency] ?? data.rates?.[currency] ?? PEGGED_PER_USD[currency];
  return rate && rate > 0 ? rate : 1;
}

async function currentUser(ctx: QueryCtx) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return null;
  return ctx.db.query("users").withIndex("by_token", (q) => q.eq("tokenIdentifier", stableToken(identity))).unique();
}

/** The user's launches, for the quota. */
async function quotaLaunches(ctx: QueryCtx, user: Doc<"users">) {
  const rows = await ctx.db.query("launches").withIndex("by_user", (q) => q.eq("userId", user._id)).collect();
  return rows.map((l) => ({ productId: l.productId as string, status: l.status, mode: l.mode }));
}

/** Products and full stores left (null: unlimited); "trial" on the free trial; undefined when Launch isn't in the plan. */
async function allowance(ctx: QueryCtx, user: Doc<"users">): Promise<LaunchAllowance | "trial" | undefined> {
  const tier = tierOf(user);
  if (tier === "free") return undefined;
  if (tier === "trial") return "trial";
  if (tier === "admin" || effectivePlan(user) === "agency") return UNLIMITED;
  return proAllowance(await quotaLaunches(ctx, user));
}

/** For the app: `allowed` null when Launch isn't open to the user, `onTrial` says it opens when they pay. */
const allowedFields = (a: LaunchAllowance | "trial" | undefined) => ({ allowed: a && a !== "trial" ? a : null, onTrial: a === "trial" });

const TRIAL_MESSAGE = "Launch opens when you subscribe to Pro: 5 products, 3 of them as full stores. The free trial covers the research tools.";

/** Why Launch is off for a big-brand product (flagged on import, or a brand in its title), or null. */
function bigBrandBlock(p: Launchable): string | null {
  const brand = bigBrandIn(p.title);
  if (!brand && !p.isBigBrand) return null;
  return `${brand ? `This looks like a ${brand} product.` : "This is a big-brand product."} Selling it risks trademark claims and Meta and Shopify bans, so Launch is off for it.`;
}

/** The Launch dialog: store, quota, suggested price and the last launch of this product. */
export const prepare = query({
  args: { productId: v.union(v.id("products"), v.id("importedProducts")) },
  handler: async (ctx, args) => {
    const user = await currentUser(ctx);
    if (!user) return null;
    const product = await getLaunchProduct(ctx, args.productId, user._id);
    if (!product) return null;
    const store = await ctx.db.query("shopifyConnections").withIndex("by_user", (q) => q.eq("userId", user._id)).unique();
    const last = await ctx.db
      .query("launches")
      .withIndex("by_user_product", (q) => q.eq("userId", user._id).eq("productId", args.productId))
      .order("desc")
      .first();
    const currency = store?.currency ?? "USD";
    return {
      ...allowedFields(await allowance(ctx, user)),
      store: store
        ? {
            shopDomain: store.shopDomain,
            shopName: store.shopName,
            locale: store.locale ?? "en",
            currency,
            viaApp: store.via === "oauth",
            // false: connected with a token before we saved the currency (shopifyImport.refreshStoreInfo reads it).
            currencyKnown: !!store.currency,
            infoComplete: !!store.currency && !!store.locale && store.shopName !== store.shopDomain,
            // Full store needs theme, page and menu access; app installs from before it need a reconnect.
            missingStoreScopes: store.via === "oauth" ? missingStoreScopes(store.scopes ?? "") : [],
          }
        : null,
      blocked: bigBrandBlock(product),
      // In the store's currency (product prices and costs are USD).
      suggested: suggestPrice({ price: product.price, cost: product.cost }, { currency, rate: await usdRate(ctx, currency) }),
      last: last ?? null,
      imported: product.kind === "imported",
      aiPhotosReady: aiPhotosReady(),
      // An AliExpress listing we matched, to fill the reviews link in.
      supplierUrl: product.supplierMatches?.find((m) => /aliexpress\./i.test(m.url) && /\/item\//.test(m.url))?.url ?? null,
    };
  },
});

const startArgs = {
  productId: v.union(v.id("products"), v.id("importedProducts")),
  language: v.string(),
  tone: v.union(v.literal("friendly"), v.literal("premium"), v.literal("bold")),
  price: v.optional(v.number()),
  publish: v.union(v.literal("DRAFT"), v.literal("ACTIVE")),
  mode: v.optional(v.union(v.literal("page"), v.literal("store"))),
  style: v.optional(v.string()),
  baseTheme: v.optional(v.union(v.literal("adspy"), v.literal("dawn"))),
  brandName: v.optional(v.string()),
  aiPhotos: v.optional(v.number()),
  reviewsUrl: v.optional(v.string()),
  /** Full store: a product page whose layout to copy (lib/pageMirror.ts). */
  mirrorUrl: v.optional(v.string()),
  /** What the owner asks the AI for, in their words (lib/designWishes.ts). */
  wishes: v.optional(v.string()),
  /** Full store: the look read from a screenshot (screenshotLook.ts), checked again here. */
  look: v.optional(v.any()),
  facts: v.optional(
    v.object({ shippingTime: v.string(), returnDays: v.number(), freeShippingFrom: v.optional(v.number()), supportEmail: v.optional(v.string()) }),
  ),
};
type StartArgs = ObjectType<typeof startArgs>;

export const start = mutation({
  args: startArgs,
  handler: async (ctx, args) => {
    const user = await currentUser(ctx);
    if (!user) throw new ConvexError({ code: "UNAUTHENTICATED", message: "Please sign in first." });
    return startLaunch(ctx, user, args);
  },
});

/**
 * Relaunch: the same product with a launch's settings (style, language, price, store facts), and new
 * AI photos or supplier reviews. With `replaceOld`, the old launch and its unused theme go once the new one is ready.
 */
export const relaunch = mutation({
  args: { launchId: v.id("launches"), aiPhotos: v.optional(v.number()), reviewsUrl: v.optional(v.string()), replaceOld: v.optional(v.boolean()) },
  handler: async (ctx, args) => {
    const user = await currentUser(ctx);
    if (!user) throw new ConvexError({ code: "UNAUTHENTICATED", message: "Please sign in first." });
    const old = await ctx.db.get("launches", args.launchId);
    if (!old || old.userId !== user._id) throw new ConvexError({ code: "NOT_FOUND", message: "Launch not found." });
    const facts = old.facts as (StartArgs["facts"] & { currency?: string }) | undefined;
    const r = await startLaunch(ctx, user, {
      productId: old.productId,
      language: old.language,
      tone: old.tone as StartArgs["tone"],
      publish: old.publish === "ACTIVE" ? "ACTIVE" : "DRAFT",
      ...(old.price ? { price: old.price } : {}),
      ...(old.mode === "store"
        ? {
            mode: "store" as const,
            style: old.style,
            ...(isBaseTheme(old.baseTheme) ? { baseTheme: old.baseTheme } : {}),
            brandName: old.brandName,
            ...(old.look ? { look: old.look } : {}),
            ...(facts
              ? {
                  facts: {
                    shippingTime: facts.shippingTime,
                    returnDays: facts.returnDays,
                    ...(facts.freeShippingFrom ? { freeShippingFrom: facts.freeShippingFrom } : {}),
                    ...(facts.supportEmail ? { supportEmail: facts.supportEmail } : {}),
                  },
                }
              : {}),
          }
        : {}),
      aiPhotos: args.aiPhotos ?? old.aiPhotos ?? 0,
      ...((args.reviewsUrl ?? old.reviewsUrl) ? { reviewsUrl: args.reviewsUrl ?? old.reviewsUrl } : {}),
      ...(old.mode === "store" && old.mirrorUrl ? { mirrorUrl: old.mirrorUrl } : {}),
      ...(old.wishes ? { wishes: old.wishes } : {}),
    });
    // A store you made live is never replaced; a running launch can't be either.
    const replaceable = old.status !== "generating" && old.status !== "publishing" && !old.themeLive && r.launchId !== old._id;
    if (args.replaceOld && replaceable) await ctx.db.patch("launches", r.launchId, { replacesLaunchId: old._id });
    return r;
  },
});

async function startLaunch(ctx: MutationCtx, user: Doc<"users">, args: StartArgs): Promise<{ launchId: Id<"launches"> }> {
  const allowed = await allowance(ctx, user);
  if (!allowed) throw new ConvexError({ code: "PLAN_REQUIRED", message: "Launch is part of Pro: 5 products, 3 of them as full stores." });
  if (allowed === "trial") throw new ConvexError({ code: "TRIAL", message: TRIAL_MESSAGE });
  const over = overQuota(await quotaLaunches(ctx, user), args.productId, args.mode === "store" ? "store" : "page", allowed);
  if (over) throw new ConvexError({ code: "LIMIT", message: over });
  const product = await getLaunchProduct(ctx, args.productId, user._id);
  if (!product) throw new ConvexError({ code: "NOT_FOUND", message: "Product not found." });
  const blocked = bigBrandBlock(product);
  if (blocked) throw new ConvexError({ code: "BLOCKED", message: blocked });
  const store = await ctx.db.query("shopifyConnections").withIndex("by_user", (q) => q.eq("userId", user._id)).unique();
  if (!store) throw new ConvexError({ code: "NO_STORE", message: "Connect your Shopify store first (Settings → Shopify)." });
  const running = await ctx.db
    .query("launches")
    .withIndex("by_user_product", (q) => q.eq("userId", user._id).eq("productId", args.productId))
    .order("desc")
    .first();
  if (running && (running.status === "generating" || running.status === "publishing")) return { launchId: running._id };
  const currency = store.currency ?? "USD";
  const price =
    args.price && args.price > 0 ? Math.round(args.price * 100) / 100 : suggestPrice(product, { currency, rate: await usdRate(ctx, currency) }).price;
  if (!price) throw new ConvexError({ code: "NO_PRICE", message: "Enter the price you'll sell it for: we couldn't tell a sensible one from this product's data." });
  let storeFields = {};
  if (args.mode === "store") {
    if (!isStoreStyle(args.style)) throw new ConvexError({ code: "BAD_STYLE", message: "Pick a style for your store." });
    if (store.via === "oauth" && missingStoreScopes(store.scopes ?? "").length) {
      throw new ConvexError({ code: "RECONNECT", message: "Building a full store needs new permissions. Reconnect your Shopify store (Settings → Shopify), then try again." });
    }
    const f = args.facts;
    const email = f?.supportEmail?.trim().slice(0, 120);
    const mirror = args.mirrorUrl?.trim() ? productUrl(/^https?:\/\//i.test(args.mirrorUrl.trim()) ? args.mirrorUrl.trim() : `https://${args.mirrorUrl.trim()}`) : null;
    if (args.mirrorUrl?.trim() && !mirror) throw new ConvexError({ code: "BAD_LINK", message: "The page to copy needs a full link, like https://store.com/products/…" });
    const look = args.look ? cleanDesign(args.look) : undefined;
    storeFields = {
      mode: "store",
      style: args.style,
      ...(args.baseTheme === "dawn" ? { baseTheme: "dawn" } : {}),
      brandName: (args.brandName?.trim() || store.shopName).slice(0, 60),
      ...(mirror ? { mirrorUrl: mirror.toString().slice(0, 2000) } : {}),
      ...(look ? { look } : {}),
      facts: {
        shippingTime: (f?.shippingTime.trim() || "5–10 business days").slice(0, 60),
        returnDays: Math.min(365, Math.max(0, Math.round(f?.returnDays ?? 30))),
        ...(f?.freeShippingFrom && f.freeShippingFrom > 0 ? { freeShippingFrom: Math.round(f.freeShippingFrom * 100) / 100 } : {}),
        ...(email && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) ? { supportEmail: email } : {}),
        currency,
      },
    };
  }
  const launchId = await ctx.db.insert("launches", {
    userId: user._id,
    productId: args.productId,
    shopDomain: store.shopDomain,
    status: "generating",
    language: args.language.slice(0, 40) || "English",
    tone: args.tone,
    publish: args.publish,
    ...(price ? { price } : {}),
    ...(args.aiPhotos && args.aiPhotos > 0 && aiPhotosReady() ? { aiPhotos: Math.min(MAX_AI_PHOTOS, Math.round(args.aiPhotos)) } : {}),
    // Reviews: the link given, else the product's own AliExpress link (real buyers of the same product).
    ...((args.reviewsUrl?.trim() || (aliexpressId(product.sourceUrl) ? product.sourceUrl : "")) ? { reviewsUrl: (args.reviewsUrl?.trim() || product.sourceUrl || "").slice(0, 2000) } : {}),
    ...(args.wishes?.trim() ? { wishes: args.wishes.trim().slice(0, MAX_WISHES) } : {}),
    ...storeFields,
    createdAt: new Date().toISOString(),
  });
  await ctx.scheduler.runAfter(0, internal.launchRun.run, { launchId });
  return { launchId };
}

export const get = query({
  args: { launchId: v.id("launches") },
  handler: async (ctx, args) => {
    const user = await currentUser(ctx);
    const l = await ctx.db.get("launches", args.launchId);
    return l && user && l.userId === user._id ? l : null;
  },
});

export const mine = query({
  args: {},
  handler: async (ctx) => {
    const user = await currentUser(ctx);
    if (!user) return [];
    const rows = await ctx.db.query("launches").withIndex("by_user", (q) => q.eq("userId", user._id)).order("desc").take(50);
    return Promise.all(rows.map(async (l) => ({ ...l, product: await getLaunchProduct(ctx, l.productId, user._id).then((p) => (p ? { title: p.title, imageUrl: p.imageUrl, imported: p.kind === "imported" } : null)) })));
  },
});

/** The Launch dashboard header: plan, quota used/left, the connected store, totals. */
export const myQuota = query({
  args: {},
  handler: async (ctx) => {
    const user = await currentUser(ctx);
    if (!user) return null;
    const allowed = await allowance(ctx, user);
    const store = await ctx.db.query("shopifyConnections").withIndex("by_user", (q) => q.eq("userId", user._id)).unique();
    const rows = await ctx.db.query("launches").withIndex("by_user", (q) => q.eq("userId", user._id)).collect();
    const now = month();
    return {
      plan: effectivePlan(user),
      aiPhotosReady: aiPhotosReady(),
      // allowed null when Launch isn't open (onTrial: it opens once they pay); left/limit null = unlimited.
      ...allowedFields(allowed),
      store: store
        ? { shopDomain: store.shopDomain, shopName: store.shopName, viaApp: store.via === "oauth", locale: store.locale ?? "en", currency: store.currency ?? "USD" }
        : null,
      totals: {
        launches: rows.length,
        published: rows.filter((l) => l.status === "published").length,
        publishedThisMonth: rows.filter((l) => l.status === "published" && (l.finishedAt ?? l.createdAt).slice(0, 7) === now).length,
      },
    };
  },
});

// ── internal steps (launchRun.ts) ────────────────────────────────────────────

export const context = internalQuery({
  args: { launchId: v.id("launches") },
  handler: async (ctx, args) => {
    const launch = await ctx.db.get("launches", args.launchId);
    if (!launch) return null;
    const product = await getLaunchProduct(ctx, launch.productId, launch.userId);
    const store = await ctx.db.query("shopifyConnections").withIndex("by_user", (q) => q.eq("userId", launch.userId)).unique();
    if (!product || !store) return { launch, product: null, store: null, ads: [], rate: 1, previousShopifyProductId: undefined, previousDiscountIds: [] };
    // The ads already selling it, best first: their angles shape the page and ad kit.
    const ads = (await Promise.all((product.adIds ?? []).slice(0, 30).map((id) => ctx.db.get("ads", id))))
      .filter((a): a is Doc<"ads"> => !!a)
      .sort((a, b) => b.aiScore - a.aiScore)
      .slice(0, 3)
      .map((a) => ({ headline: a.headline, bodyText: a.bodyText, platform: a.platform, ...(a.spokenHook ? { spokenHook: a.spokenHook } : {}) }));
    // The product an earlier launch of this product created in this store: launching again updates it.
    const earlier = await ctx.db
      .query("launches")
      .withIndex("by_user_product", (q) => q.eq("userId", launch.userId).eq("productId", launch.productId))
      .order("desc")
      .take(20);
    const previousShopifyProductId = earlier.find((l) => l._id !== launch._id && l.shopDomain === store.shopDomain && l.shopifyProductId)?.shopifyProductId;
    // The bundle discounts earlier launches of it made in this store, which this one replaces.
    const previousDiscountIds = [...new Set(earlier.filter((l) => l._id !== launch._id && l.shopDomain === store.shopDomain).flatMap((l) => l.bundleDiscountIds ?? []))];
    // rate: store currency per USD, for the supplier cost we send to Shopify.
    // Admins see the AI provider's own error when a launch fails.
    const owner = await ctx.db.get("users", launch.userId);
    const isAdmin = owner?.role === "admin";
    return { launch, product, store, ads, rate: await usdRate(ctx, store.currency ?? "USD"), previousShopifyProductId, previousDiscountIds, isAdmin, provider: providerOf(owner) };
  },
});

export const setStatus = internalMutation({
  args: {
    launchId: v.id("launches"),
    status: v.string(),
    copy: v.optional(v.any()),
    shopifyProductId: v.optional(v.string()),
    adminUrl: v.optional(v.string()),
    storeUrl: v.optional(v.string()),
    error: v.optional(v.string()),
    store: v.optional(v.any()),
    productHandle: v.optional(v.string()),
    pageHandles: v.optional(v.record(v.string(), v.string())),
    step: v.optional(v.string()),
    themeId: v.optional(v.string()),
    themePreviewUrl: v.optional(v.string()),
    themeEditorUrl: v.optional(v.string()),
    aiPhotoUrls: v.optional(v.array(v.string())),
    aiPhotoIds: v.optional(v.array(v.id("_storage"))),
    aiPhotoNote: v.optional(v.string()),
    reviews: v.optional(v.any()),
    reviewsNote: v.optional(v.string()),
    bundleOff: v.optional(v.array(v.number())),
    bundlesNote: v.optional(v.string()),
    bundleDiscountIds: v.optional(v.array(v.string())),
    bundleQty: v.optional(v.array(v.number())),
    mirror: v.optional(v.any()),
    design: v.optional(v.any()),
    marginNote: v.optional(v.string()),
  },
  handler: async (ctx, { launchId, ...patch }) => {
    const launch = await ctx.db.get("launches", launchId);
    if (!launch) return;
    const done = patch.status === "published" || patch.status === "failed";
    await ctx.db.patch("launches", launchId, { ...Object.fromEntries(Object.entries(patch).filter(([, x]) => x !== undefined)), ...(done ? { finishedAt: new Date().toISOString() } : {}) });
    if (patch.status === "published") {
      // Counts toward the quota only once it's live in the store.
      const row = await ctx.db.query("launchUsage").withIndex("by_user_month", (q) => q.eq("userId", launch.userId).eq("month", month())).unique();
      if (row) await ctx.db.patch("launchUsage", row._id, { count: row.count + 1 });
      else await ctx.db.insert("launchUsage", { userId: launch.userId, month: month(), count: 1 });
    }
  },
});

// ── Ad images (launchAds.ts) ─────────────────────────────────────────────────

export const MAX_AD_IMAGE_RUNS = 3;

/** Claims an ad-image run for the launch's owner: the launch, its product's photos, and the ad kit. */
export const startAdImages = internalMutation({
  args: { launchId: v.id("launches"), token: v.string() },
  handler: async (ctx, args) => {
    const user = await ctx.db.query("users").withIndex("by_token", (q) => q.eq("tokenIdentifier", args.token)).unique();
    const l = await ctx.db.get("launches", args.launchId);
    if (!user || !l || l.userId !== user._id) return { error: "Launch not found." };
    const adKit = (l.copy as { adKit?: { angle: string; hook: string }[] } | undefined)?.adKit ?? [];
    if (l.status !== "published" || !adKit.length) return { error: "This launch has no ad kit yet." };
    if (l.adImagesStatus === "making") return { error: "The ad images are already being made." };
    if ((l.adImageRuns ?? 0) >= MAX_AD_IMAGE_RUNS) return { error: `You've made ad images ${MAX_AD_IMAGE_RUNS} times for this launch.` };
    const product = await getLaunchProduct(ctx, l.productId, user._id);
    if (!product) return { error: "The product is gone." };
    await ctx.db.patch("launches", l._id, { adImagesStatus: "making", adImagesNote: undefined, adImageRuns: (l.adImageRuns ?? 0) + 1 });
    return { product: { title: product.title, category: product.category, imageUrl: product.imageUrl, images: product.images ?? [] }, aiPhotoUrls: l.aiPhotoUrls ?? [], adKit };
  },
});

/** The owner's launch with AI photos to use as ad pictures, or why not. */
export const aiPhotosForAds = internalQuery({
  args: { launchId: v.id("launches"), token: v.string() },
  handler: async (ctx, args) => {
    const user = await ctx.db.query("users").withIndex("by_token", (q) => q.eq("tokenIdentifier", args.token)).unique();
    const l = await ctx.db.get("launches", args.launchId);
    if (!user || !l || l.userId !== user._id) return { error: "Launch not found." };
    const adKit = (l.copy as { adKit?: { angle: string }[] } | undefined)?.adKit ?? [];
    if (!adKit.length) return { error: "This launch has no ad kit yet." };
    if (!l.aiPhotoIds?.length) return { error: "This launch has no AI photos. Launch it again with AI photos to use them here." };
    if (l.adImagesStatus === "making") return { error: "The ad images are already being made." };
    return { photoIds: l.aiPhotoIds, angles: adKit.map((a) => a.angle) };
  },
});

export const saveAdImages = internalMutation({
  args: {
    launchId: v.id("launches"),
    images: v.array(v.object({ id: v.id("_storage"), url: v.string(), angle: v.string(), ad: v.number() })),
    note: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const l = await ctx.db.get("launches", args.launchId);
    if (!l) return;
    // A new set replaces the old one; keep the old set if nothing new came out. AI photos used as ad pictures stay.
    const aiPhotos = new Set<string>(l.aiPhotoIds ?? []);
    const replaced = args.images.length ? (l.adImages ?? []).filter((a) => !aiPhotos.has(a.id)) : [];
    for (const old of replaced) await ctx.storage.delete(old.id).catch(() => {});
    await ctx.db.patch("launches", args.launchId, {
      adImagesStatus: "done",
      adImagesNote: args.note,
      ...(args.images.length ? { adImages: args.images } : {}),
    });
  },
});

// ── Full store ───────────────────────────────────────────────────────────────

/** Makes the theme a Full store launch built the store's live theme. */
export const publishTheme = mutation({
  args: { launchId: v.id("launches") },
  handler: async (ctx, args) => {
    const user = await currentUser(ctx);
    const l = await ctx.db.get("launches", args.launchId);
    if (!user || !l || l.userId !== user._id) throw new ConvexError({ code: "NOT_FOUND", message: "Launch not found." });
    if (!l.themeId || l.status !== "published") throw new ConvexError({ code: "NOT_READY", message: "The store isn't ready yet." });
    if (l.themeLive) return;
    await ctx.db.patch("launches", args.launchId, { step: "going-live", error: undefined });
    await ctx.scheduler.runAfter(0, internal.launchRun.publishTheme, { launchId: args.launchId });
  },
});

export const markThemeLive = internalMutation({
  args: { launchId: v.id("launches"), error: v.optional(v.string()) },
  handler: async (ctx, args) => {
    await ctx.db.patch("launches", args.launchId, args.error ? { error: args.error, step: undefined } : { themeLive: true, error: undefined, step: undefined });
  },
});

/** Pages Full store created, kept per store so the next store launch updates them instead of adding more. */
export const saveStorePages = internalMutation({
  args: { userId: v.id("users"), pages: v.record(v.string(), v.string()) },
  handler: async (ctx, args) => {
    const conn = await ctx.db.query("shopifyConnections").withIndex("by_user", (q) => q.eq("userId", args.userId)).unique();
    if (conn) await ctx.db.patch("shopifyConnections", conn._id, { storePages: { ...(conn.storePages ?? {}), ...args.pages } });
  },
});

/** What the theme download (storeThemeHttp.ts) builds the zip from. */
export const themeSource = internalQuery({
  args: { launchId: v.id("launches") },
  handler: async (ctx, args) => {
    const l = await ctx.db.get("launches", args.launchId);
    if (!l || l.mode !== "store" || !l.store || !l.productHandle || !isStoreStyle(l.style)) return null;
    return {
      style: l.style,
      baseTheme: isBaseTheme(l.baseTheme) ? l.baseTheme : ("adspy" as const),
      brandName: l.brandName ?? "",
      productHandle: l.productHandle,
      pageHandles: l.pageHandles ?? {},
      store: l.store,
      title: (l.copy as { title?: string } | undefined)?.title ?? "",
      facts: l.facts,
      bundleOff: l.bundleOff,
      bundleQty: l.bundleQty,
      mirror: l.mirror as PageMirror | undefined,
      design: l.design as DesignWishes | undefined,
      aiPhotos: l.aiPhotoUrls?.length ?? 0,
    };
  },
});
