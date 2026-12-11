import { ConvexError, v } from "convex/values";
import { internalQuery, mutation, query } from "./_generated/server";
import { stableToken } from "./lib/authIdentity";
import { isAiProvider, providerOf, type AiProvider } from "./lib/aiProvider";

// The AI model the user writes with on the Launch site: Claude or Kimi (users.aiModel). Kimi needs KIMI_API_KEY on the server.

const kimiReady = () => !!process.env.KIMI_API_KEY?.trim();

export const mine = query({
  args: {},
  handler: async (ctx): Promise<{ model: AiProvider; kimiAvailable: boolean } | null> => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return null;
    const user = await ctx.db.query("users").withIndex("by_token", (q) => q.eq("tokenIdentifier", stableToken(identity))).unique();
    if (!user) return null;
    return { model: providerOf(user), kimiAvailable: kimiReady() };
  },
});

export const set = mutation({
  args: { model: v.string() },
  handler: async (ctx, args): Promise<void> => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new ConvexError({ code: "UNAUTHENTICATED", message: "Please sign in first." });
    if (!isAiProvider(args.model)) throw new ConvexError({ code: "BAD_REQUEST", message: "Pick Claude or Kimi." });
    if (args.model === "kimi" && !kimiReady()) throw new ConvexError({ code: "NOT_SET_UP", message: "Kimi isn't switched on yet (KIMI_API_KEY)." });
    const user = await ctx.db.query("users").withIndex("by_token", (q) => q.eq("tokenIdentifier", stableToken(identity))).unique();
    if (!user) throw new ConvexError({ code: "UNAUTHENTICATED", message: "Please sign in first." });
    await ctx.db.patch("users", user._id, { aiModel: args.model });
  },
});

/** The provider for a signed-in token, for actions (screenshotLook.read). */
export const forToken = internalQuery({
  args: { token: v.string() },
  handler: async (ctx, args): Promise<AiProvider> => {
    const user = await ctx.db.query("users").withIndex("by_token", (q) => q.eq("tokenIdentifier", args.token)).unique();
    return providerOf(user);
  },
});
