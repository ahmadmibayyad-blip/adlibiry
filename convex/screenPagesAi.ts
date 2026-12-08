"use node";

import Anthropic from "@anthropic-ai/sdk";
import { ConvexError, v } from "convex/values";
import { action, internalAction, type ActionCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { stableToken } from "./lib/authIdentity";
import { claudeErrorMessage } from "./lib/claudeErrors";
import { claudeClient } from "./lib/claudeClient";
import { claimAiRequest } from "./lib/aiQuota";
import { MAX_NOTES, SCREEN_PAGE_SYSTEM, WRITE_PAGE_SYSTEM, createPrompt, editPrompt, extractHtml, isPageKind, reviewsBrief, writePrompt } from "./lib/screenPage";
import { readReviews, reviewLinks } from "./lib/pageReviews";
import { templateBrief, templateById } from "./lib/pageTemplates";
import { partsNote, screenshotProblem } from "./lib/screenshots";
import { pexelsSearchUrl, pickPhoto, placeholders, withPhotos, type PhotoCredit } from "./lib/pexels";

// Screenshot to page: create() keeps the screenshot parts in Convex storage and starts run(), which asks
// Claude for the page; edit() asks for a change to a page. The page shows progress from screenPages.get.

const imageArg = v.object({ data: v.string(), mediaType: v.string() });

async function signedIn(ctx: ActionCtx): Promise<string> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) throw new ConvexError({ code: "UNAUTHENTICATED", message: "Please sign in first." });
  return stableToken(identity);
}

export const create = action({
  args: { images: v.array(imageArg), notes: v.optional(v.string()), productIds: v.optional(v.array(v.id("importedProducts"))) },
  handler: async (ctx, args): Promise<{ id: Id<"screenPages"> }> => {
    const problem = screenshotProblem(args.images);
    if (problem) throw new ConvexError({ code: "BAD_REQUEST", message: problem });
    if (!process.env.ANTHROPIC_API_KEY) throw new ConvexError({ code: "NOT_CONFIGURED", message: "AI isn't set up yet (missing ANTHROPIC_API_KEY)." });
    const pre = await ctx.runQuery(internal.screenPages.before, { token: await signedIn(ctx) });
    if (!pre) throw new ConvexError({ code: "UNAUTHENTICATED", message: "Please sign in first." });
    if (pre.message) throw new ConvexError({ code: "LIMIT", message: pre.message });
    await claimAiRequest(ctx);
    const imageIds = await Promise.all(args.images.map((p) => ctx.storage.store(new Blob([Buffer.from(p.data, "base64")], { type: p.mediaType }))));
    const notes = args.notes?.trim().slice(0, MAX_NOTES);
    const id = await ctx.runMutation(internal.screenPages.insert, {
      userId: pre.userId,
      imageIds,
      ...(notes ? { notes } : {}),
      ...(args.productIds?.length ? { productIds: args.productIds } : {}),
    });
    await ctx.scheduler.runAfter(0, internal.screenPagesAi.run, { id });
    return { id };
  },
});

/** A sales page (listicle, advertorial, long sales page) written around the user's product, without a screenshot. */
export const write = action({
  args: {
    kind: v.string(),
    productIds: v.array(v.id("importedProducts")),
    notes: v.optional(v.string()),
    reviewsUrl: v.optional(v.string()),
    template: v.optional(v.string()),
  },
  handler: async (ctx, args): Promise<{ id: Id<"screenPages"> }> => {
    if (!isPageKind(args.kind)) throw new ConvexError({ code: "BAD_REQUEST", message: "Pick a page type." });
    const template = args.template ? templateById(args.template) : undefined;
    if (args.template && template?.kind !== args.kind) throw new ConvexError({ code: "BAD_REQUEST", message: "That template isn't available. Pick another one." });
    if (!args.productIds.length) throw new ConvexError({ code: "BAD_REQUEST", message: "Add the product the page sells first." });
    if (!process.env.ANTHROPIC_API_KEY) throw new ConvexError({ code: "NOT_CONFIGURED", message: "AI isn't set up yet (missing ANTHROPIC_API_KEY)." });
    const pre = await ctx.runQuery(internal.screenPages.before, { token: await signedIn(ctx) });
    if (!pre) throw new ConvexError({ code: "UNAUTHENTICATED", message: "Please sign in first." });
    if (pre.message) throw new ConvexError({ code: "LIMIT", message: pre.message });
    await claimAiRequest(ctx);
    const notes = args.notes?.trim().slice(0, MAX_NOTES);
    const id = await ctx.runMutation(internal.screenPages.insert, {
      userId: pre.userId,
      imageIds: [],
      kind: args.kind,
      productIds: args.productIds,
      ...(reviewLinks(args.reviewsUrl).length ? { reviewsUrl: reviewLinks(args.reviewsUrl).join("\n") } : {}),
      ...(template ? { template: template.id } : {}),
      ...(notes ? { notes } : {}),
    });
    await ctx.scheduler.runAfter(0, internal.screenPagesAi.run, { id });
    return { id };
  },
});

export const edit = action({
  args: { id: v.id("screenPages"), change: v.string() },
  handler: async (ctx, args): Promise<void> => {
    const change = args.change.trim().slice(0, MAX_NOTES);
    if (!change) throw new ConvexError({ code: "BAD_REQUEST", message: "Say what to change." });
    const pre = await ctx.runQuery(internal.screenPages.before, { token: await signedIn(ctx) });
    if (!pre) throw new ConvexError({ code: "UNAUTHENTICATED", message: "Please sign in first." });
    if (pre.message) throw new ConvexError({ code: "LIMIT", message: pre.message });
    await claimAiRequest(ctx);
    const refused = await ctx.runMutation(internal.screenPages.startEdit, { id: args.id, userId: pre.userId, change });
    if (refused) throw new ConvexError({ code: "BAD_REQUEST", message: refused });
    await ctx.scheduler.runAfter(0, internal.screenPagesAi.run, { id: args.id });
  },
});

/** The page's placeholder photos swapped for matching Pexels photos (lib/pexels.ts); as it was without PEXELS_API_KEY. */
async function realPhotos(html: string): Promise<{ html: string; credits: PhotoCredit[] }> {
  const key = process.env.PEXELS_API_KEY?.trim();
  const wanted = placeholders(html).slice(0, 12);
  if (!key || !wanted.length) return { html, credits: [] };
  const used = new Set<number>();
  const photos = new Map<string, string>();
  const credits: PhotoCredit[] = [];
  for (const p of wanted) {
    try {
      const res = await fetch(pexelsSearchUrl(p), { headers: { Authorization: key }, signal: AbortSignal.timeout(10_000) });
      if (!res.ok) {
        console.warn("Pexels:", res.status);
        if (res.status === 429 || res.status === 401) break; // out of searches this hour, or a bad key
        continue;
      }
      const picked = pickPhoto(await res.json().catch(() => null), p, used);
      if (!picked) continue;
      photos.set(p.url, picked.src);
      if (!credits.some((c) => c.photographerUrl === picked.credit.photographerUrl)) credits.push(picked.credit);
    } catch {
      // keep this placeholder
    }
  }
  return { html: withPhotos(html, photos), credits };
}

const templateBriefFor = (id: string) => {
  const t = templateById(id);
  return t ? templateBrief(t) : undefined;
};

/** Makes the page (or applies the pending change) and saves it; a failure is saved on the page. */
export const run = internalAction({
  args: { id: v.id("screenPages") },
  handler: async (ctx, args): Promise<void> => {
    const c = await ctx.runQuery(internal.screenPages.context, { id: args.id });
    if (!c || c.page.status !== "making") return;
    const { page, products, isAdmin } = c;
    try {
      const images: Anthropic.ImageBlockParam[] = [];
      for (const id of page.imageIds) {
        const blob = await ctx.storage.get(id);
        if (!blob) continue;
        const type = /^image\/(jpeg|png|webp)$/.test(blob.type) ? (blob.type as "image/jpeg") : "image/jpeg";
        images.push({ type: "image", source: { type: "base64", media_type: type, data: Buffer.from(await blob.arrayBuffer()).toString("base64") } });
      }
      const kind = isPageKind(page.kind) ? page.kind : null;
      if (!images.length && !kind) {
        await ctx.runMutation(internal.screenPages.fail, { id: args.id, error: "The screenshot is gone. Upload it again." });
        return;
      }
      if (kind && !page.html && !products.length) {
        await ctx.runMutation(internal.screenPages.fail, { id: args.id, error: "The product is gone. Add it again." });
        return;
      }
      const note = kind ? "" : partsNote(images.length);
      // A new sales page quotes the real reviews from its reviews box, each with its source; never made-up ones.
      let reviews = "";
      if (kind && !page.html && page.reviewsUrl) {
        const found = await readReviews(reviewLinks(page.reviewsUrl), 8);
        if (found) {
          reviews = reviewsBrief(
            found.items.map((r) => ({ name: r.name, rating: r.rating, text: r.text, source: r.source || "AliExpress" })),
            { average: found.average, total: found.total, from: found.from || "AliExpress" },
          );
        }
      }
      const prompt =
        page.pending && page.html
          ? editPrompt(page.html, page.pending, note)
          : kind
            ? writePrompt(kind, products, page.notes, reviews, page.template ? templateBriefFor(page.template) : undefined)
            : createPrompt(note, page.notes, products);
      // About 450 s for 16k tokens. Capped at 7 minutes with no retries, so with the photo searches (2 min at most) it
      // ends inside Convex's 10-minute action limit and a slow answer is saved as a failure instead of stopping mid-way.
      const message = await claudeClient().messages.create(
        {
          model: "claude-opus-5-5",
          max_tokens: 16000,
          system: kind ? WRITE_PAGE_SYSTEM : SCREEN_PAGE_SYSTEM,
          messages: [{ role: "user", content: [...images, { type: "text", text: prompt }] }],
          output_config: { effort: "low" },
        },
        { timeout: 7 * 60_000, maxRetries: 0 },
      );
      const answer = message.content.map((b) => (b.type === "text" ? b.text : "")).join("");
      const html = message.stop_reason === "refusal" ? null : extractHtml(answer);
      if (!html) {
        await ctx.runMutation(internal.screenPages.fail, { id: args.id, error: kind ? "The AI didn't return a page. Try again." : "The AI didn't return a page. Try again, or try a clearer screenshot." });
        return;
      }
      const real = await realPhotos(html);
      await ctx.runMutation(internal.screenPages.finish, { id: args.id, html: real.html, ...(real.credits.length ? { photoCredits: real.credits } : {}) });
    } catch (error) {
      console.error("Screenshot to page failed", error);
      const reason = error instanceof Anthropic.APIError ? claudeErrorMessage(error, isAdmin) : "Something went wrong while making the page. Try again.";
      await ctx.runMutation(internal.screenPages.fail, { id: args.id, error: reason });
    }
  },
});
