"use node";

import { v } from "convex/values";
import { internalAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { claudeClient } from "./lib/claudeClient";
import { PAGE_TEMPLATES, templateById } from "./lib/pageTemplates";
import { realPhotos } from "./lib/realPhotos";
import { WRITE_PAGE_SYSTEM, extractHtml } from "./lib/screenPage";
import { samplePrompt } from "./lib/templateSamples";

// Writes the real example page of a template (run from the Convex dashboard or `npx convex run --prod`; each page costs one AI page,
// about like a user's sales page). generateAll starts every template without one, a minute apart, so the AI isn't hit all at once.

export const generateOne = internalAction({
  args: { templateId: v.string() },
  handler: async (ctx, args): Promise<{ ok: boolean; error?: string }> => {
    const t = templateById(args.templateId);
    if (!t) return { ok: false, error: "No such template" };
    try {
      const message = await claudeClient().messages.create(
        {
          model: "claude-opus-5-5",
          max_tokens: 16000,
          system: WRITE_PAGE_SYSTEM,
          messages: [{ role: "user", content: [{ type: "text", text: samplePrompt(t) }] }],
          output_config: { effort: "low" },
        },
        { timeout: 7 * 60_000, maxRetries: 0 },
      );
      const answer = message.content.map((b) => (b.type === "text" ? b.text : "")).join("");
      const html = message.stop_reason === "refusal" ? null : extractHtml(answer);
      if (!html) return { ok: false, error: "The AI didn't return a page" };
      const real = await realPhotos(html);
      await ctx.runMutation(internal.templateSamples.save, { templateId: t.id, html: real.html, ...(real.credits.length ? { credits: real.credits } : {}) });
      return { ok: true };
    } catch (e) {
      console.error("Template sample failed", t.id, e instanceof Error ? e.message : e);
      return { ok: false, error: e instanceof Error ? e.message.slice(0, 200) : "failed" };
    }
  },
});

/** Starts the samples of every template that has none (`force`: all), one a minute. Returns the template ids started. */
export const generateAll = internalAction({
  args: { force: v.optional(v.boolean()) },
  handler: async (ctx, args): Promise<string[]> => {
    const started: string[] = [];
    for (const t of PAGE_TEMPLATES) {
      if (!args.force && (await ctx.runQuery(internal.templateSamples.has, { templateId: t.id }))) continue;
      await ctx.scheduler.runAfter(started.length * 60_000, internal.templateSamplesAi.generateOne, { templateId: t.id });
      started.push(t.id);
    }
    return started;
  },
});
