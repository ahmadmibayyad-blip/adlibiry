import { v } from "convex/values";
import { internalMutation, internalQuery } from "./_generated/server";

// Store tools' records (storeTools.ts does the Shopify work): the signed-in user's store and the themes their Full store
// launches installed there, and the discounts and add-ons the modules made, so a later save replaces them.

export const context = internalQuery({
  args: { token: v.string() },
  handler: async (ctx, args) => {
    const user = await ctx.db.query("users").withIndex("by_token", (q) => q.eq("tokenIdentifier", args.token)).unique();
    if (!user) return null;
    const store = await ctx.db.query("shopifyConnections").withIndex("by_user", (q) => q.eq("userId", user._id)).unique();
    if (!store) return { userId: user._id, store: null, launchThemes: [], tools: null };
    const launches = await ctx.db.query("launches").withIndex("by_user", (q) => q.eq("userId", user._id)).order("desc").take(100);
    const launchThemes = launches
      .filter((l) => l.mode === "store" && l.themeId && l.shopDomain === store.shopDomain && l.baseTheme !== "dawn")
      .map((l) => l.themeId!)
      .filter((id, i, all) => all.indexOf(id) === i)
      .slice(0, 10);
    const tools = await ctx.db
      .query("storeTools")
      .withIndex("by_user_shop", (q) => q.eq("userId", user._id).eq("shopDomain", store.shopDomain))
      .unique();
    return { userId: user._id, store, launchThemes, tools };
  },
});

export const saveTools = internalMutation({
  args: {
    userId: v.id("users"),
    shopDomain: v.string(),
    bundleDiscountIds: v.optional(v.array(v.string())),
    bundleTitles: v.optional(v.array(v.string())),
    giftDiscountId: v.optional(v.union(v.string(), v.null())),
    giftTitle: v.optional(v.union(v.string(), v.null())),
    giftMinQty: v.optional(v.number()),
    upsellProductIds: v.optional(v.array(v.string())),
  },
  handler: async (ctx, { userId, shopDomain, giftDiscountId, giftTitle, ...rest }) => {
    const row = await ctx.db.query("storeTools").withIndex("by_user_shop", (q) => q.eq("userId", userId).eq("shopDomain", shopDomain)).unique();
    const patch = {
      ...rest,
      ...(giftDiscountId !== undefined ? { giftDiscountId: giftDiscountId ?? undefined } : {}),
      ...(giftTitle !== undefined ? { giftTitle: giftTitle ?? undefined } : {}),
      updatedAt: Date.now(),
    };
    if (row) await ctx.db.patch("storeTools", row._id, patch);
    else await ctx.db.insert("storeTools", { userId, shopDomain, ...patch });
  },
});
