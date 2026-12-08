import { ConvexError, v } from "convex/values";
import { internalMutation, internalQuery, mutation, query, type QueryCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { stableToken } from "./lib/authIdentity";
import { byTier } from "./lib/billing";
import { IMAGE_LAB_RUNS, MAX_LAB_PHOTOS } from "./lib/storeTools";

// Image Lab (imageLab.ts makes the photos): the user's photos, newest first, and how many they may make a day.

const DAY_MS = 86_400_000;
export const IMAGE_LAB_KEEP = 60;
const STUCK_MS = 10 * 60_000;

async function me(ctx: QueryCtx) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return null;
  return ctx.db.query("users").withIndex("by_token", (q) => q.eq("tokenIdentifier", stableToken(identity))).unique();
}

export const mine = query({
  args: {},
  handler: async (ctx) => {
    const user = await me(ctx);
    if (!user) return null;
    const limit = byTier(user, IMAGE_LAB_RUNS);
    const rows = await ctx.db.query("imageLabPhotos").withIndex("by_user", (q) => q.eq("userId", user._id)).order("desc").take(IMAGE_LAB_KEEP);
    const now = Date.now();
    const used = rows.filter((r) => r.at > now - DAY_MS && r.status !== "failed").length;
    return {
      limit,
      used,
      ready: !!process.env.GEMINI_API_KEY?.trim(),
      photos: await Promise.all(
        rows.map(async (r) => ({
          _id: r._id,
          style: r.style,
          productTitle: r.productTitle,
          status: r.status === "making" && now - r.at > STUCK_MS ? "failed" : r.status,
          error: r.error ?? (r.status === "making" && now - r.at > STUCK_MS ? "This took too long. Try again." : undefined),
          url: r.storageId ? await ctx.storage.getUrl(r.storageId) : null,
          at: r.at,
        })),
      ),
    };
  },
});

export const remove = mutation({
  args: { id: v.id("imageLabPhotos") },
  handler: async (ctx, args) => {
    const user = await me(ctx);
    const row = await ctx.db.get("imageLabPhotos", args.id);
    if (!user || !row || row.userId !== user._id) throw new ConvexError({ code: "NOT_FOUND", message: "Photo not found." });
    if (row.storageId) await ctx.storage.delete(row.storageId);
    await ctx.db.delete("imageLabPhotos", row._id);
  },
});

/** Claims `count` photos of today's allowance as "making" rows; the product must be the user's own. */
export const claim = internalMutation({
  args: { token: v.string(), productId: v.id("importedProducts"), style: v.string(), count: v.number() },
  handler: async (ctx, args): Promise<{ ids: Id<"imageLabPhotos">[]; product: { title: string; description: string; photos: string[] } }> => {
    const user = await ctx.db.query("users").withIndex("by_token", (q) => q.eq("tokenIdentifier", args.token)).unique();
    if (!user) throw new ConvexError({ code: "UNAUTHENTICATED", message: "Please sign in first." });
    const product = await ctx.db.get("importedProducts", args.productId);
    if (!product || product.userId !== user._id) throw new ConvexError({ code: "NOT_FOUND", message: "Add the product again." });
    const limit = byTier(user, IMAGE_LAB_RUNS);
    const now = Date.now();
    const today = await ctx.db.query("imageLabPhotos").withIndex("by_user", (q) => q.eq("userId", user._id).gt("at", now - DAY_MS)).take(limit + MAX_LAB_PHOTOS);
    const used = today.filter((r) => r.status !== "failed").length;
    const count = Math.max(1, Math.min(MAX_LAB_PHOTOS, Math.round(args.count)));
    if (!limit) throw new ConvexError({ code: "LIMIT", message: "Image Lab is part of Pro. Upgrade to make product photos." });
    if (used + count > limit) throw new ConvexError({ code: "LIMIT", message: `You have ${Math.max(0, limit - used)} photos left today.` });
    const ids: Id<"imageLabPhotos">[] = [];
    for (let i = 0; i < count; i++) ids.push(await ctx.db.insert("imageLabPhotos", { userId: user._id, style: args.style, productTitle: product.title.slice(0, 120), status: "making", at: now }));
    // Older photos beyond the newest IMAGE_LAB_KEEP go.
    const old = await ctx.db.query("imageLabPhotos").withIndex("by_user", (q) => q.eq("userId", user._id)).order("desc").take(IMAGE_LAB_KEEP + 20);
    for (const r of old.slice(IMAGE_LAB_KEEP)) {
      if (r.storageId) await ctx.storage.delete(r.storageId);
      await ctx.db.delete("imageLabPhotos", r._id);
    }
    return { ids, product: { title: product.title, description: product.description, photos: [product.imageUrl, ...product.images].filter(Boolean) } };
  },
});

export const finish = internalMutation({
  args: { id: v.id("imageLabPhotos"), storageId: v.optional(v.id("_storage")), error: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const row = await ctx.db.get("imageLabPhotos", args.id);
    if (!row) {
      if (args.storageId) await ctx.storage.delete(args.storageId);
      return;
    }
    await ctx.db.patch("imageLabPhotos", row._id, args.storageId ? { status: "done", storageId: args.storageId } : { status: "failed", error: (args.error ?? "The photo couldn't be made.").slice(0, 300) });
  },
});

export const pending = internalQuery({
  args: { ids: v.array(v.id("imageLabPhotos")) },
  handler: async (ctx, args) => (await Promise.all(args.ids.map((id) => ctx.db.get("imageLabPhotos", id)))).filter((r) => r?.status === "making").length,
});
