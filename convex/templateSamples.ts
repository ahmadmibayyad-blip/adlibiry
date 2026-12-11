import { ConvexError, v } from "convex/values";
import { internalMutation, internalQuery, query } from "./_generated/server";

// Real example pages for the template picker (lib/templateSamples.ts), written by templateSamplesAi.ts.

/** Which templates have a sample page, for the "Real example" mark in the picker. */
export const ids = query({
  args: {},
  handler: async (ctx): Promise<string[]> => {
    if (!(await ctx.auth.getUserIdentity())) return [];
    const rows = await ctx.db.query("templateSamples").take(100);
    return rows.map((r) => r.templateId);
  },
});

/** One template's sample page (HTML, shown in a sandboxed frame), or null. */
export const get = query({
  args: { templateId: v.string() },
  handler: async (ctx, args): Promise<{ html: string; credits: { photographer: string; photographerUrl: string }[] } | null> => {
    if (!(await ctx.auth.getUserIdentity())) throw new ConvexError({ code: "UNAUTHENTICATED", message: "Please sign in first." });
    const row = await ctx.db.query("templateSamples").withIndex("by_template", (q) => q.eq("templateId", args.templateId)).unique();
    return row ? { html: row.html, credits: (row.credits ?? []).map((c) => ({ photographer: c.photographer, photographerUrl: c.photographerUrl })) } : null;
  },
});

export const has = internalQuery({
  args: { templateId: v.string() },
  handler: async (ctx, args): Promise<boolean> => {
    const row = await ctx.db.query("templateSamples").withIndex("by_template", (q) => q.eq("templateId", args.templateId)).unique();
    return !!row;
  },
});

export const save = internalMutation({
  args: {
    templateId: v.string(),
    html: v.string(),
    credits: v.optional(v.array(v.object({ photographer: v.string(), photographerUrl: v.string(), pexelsUrl: v.string() }))),
  },
  handler: async (ctx, args) => {
    const row = await ctx.db.query("templateSamples").withIndex("by_template", (q) => q.eq("templateId", args.templateId)).unique();
    const doc = { templateId: args.templateId, html: args.html, ...(args.credits?.length ? { credits: args.credits } : {}), createdAt: new Date().toISOString() };
    if (row) await ctx.db.replace("templateSamples", row._id, doc);
    else await ctx.db.insert("templateSamples", doc);
  },
});
