"use node";

import { ConvexError, v } from "convex/values";
import { action, internalAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { stableToken } from "./lib/authIdentity";
import { downloadPhoto, generateImage } from "./lib/aiPhotoRun";
import { IMAGE_RATIOS, imageLabPrompt, isImageStyle } from "./lib/storeTools";

// Image Lab (Tools → Image Lab, like Sternify's): new photos of the user's product in a style (lifestyle, on a model, phone
// shot, studio, brand, ad) made from its real photo with Google's image model (lib/aiPhotoRun.ts, GEMINI_API_KEY).
// make() claims the photos (imageLabData.claim) and schedules run(), which saves each one as it's ready.

export const make = action({
  args: { productId: v.id("importedProducts"), photoUrl: v.optional(v.string()), style: v.string(), ratio: v.optional(v.string()), count: v.number(), notes: v.optional(v.string()) },
  handler: async (ctx, args): Promise<{ count: number }> => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new ConvexError({ code: "UNAUTHENTICATED", message: "Please sign in first." });
    if (!isImageStyle(args.style)) throw new ConvexError({ code: "BAD_REQUEST", message: "Pick a style." });
    if (!process.env.GEMINI_API_KEY?.trim()) throw new ConvexError({ code: "NOT_CONFIGURED", message: "Image Lab isn't switched on yet (missing GEMINI_API_KEY)." });
    const { ids, product } = await ctx.runMutation(internal.imageLabData.claim, { token: stableToken(identity), productId: args.productId, style: args.style, count: args.count });
    const photo = args.photoUrl && product.photos.includes(args.photoUrl) ? args.photoUrl : product.photos[0];
    await ctx.scheduler.runAfter(0, internal.imageLab.run, {
      ids,
      photoUrl: photo ?? "",
      prompt: imageLabPrompt(args.style, product, args.notes),
      ratio: (IMAGE_RATIOS as readonly string[]).includes(args.ratio ?? "") ? args.ratio! : "1:1",
    });
    return { count: ids.length };
  },
});

export const run = internalAction({
  args: { ids: v.array(v.id("imageLabPhotos")), photoUrl: v.string(), prompt: v.string(), ratio: v.string() },
  handler: async (ctx, args) => {
    const photo = args.photoUrl ? await downloadPhoto(args.photoUrl) : null;
    if (!photo) {
      for (const id of args.ids) await ctx.runMutation(internal.imageLabData.finish, { id, error: "The product photo couldn't be downloaded. Add the product again." });
      return;
    }
    const key = process.env.GEMINI_API_KEY?.trim() ?? "";
    // The model makes them side by side; they're saved one after another.
    const images = await Promise.all(
      args.ids.map((_, i) => generateImage(key, `${args.prompt}\nVariation ${i + 1}: a different angle and composition from the others.`, photo, args.ratio)),
    );
    for (const [i, image] of images.entries()) {
      if ("error" in image) {
        console.warn("Image Lab failed", image.error.slice(0, 200));
        await ctx.runMutation(internal.imageLabData.finish, { id: args.ids[i], error: "The image model didn't make this photo. Try again." });
        continue;
      }
      await ctx.runMutation(internal.imageLabData.finish, { id: args.ids[i], storageId: await ctx.storage.store(image) });
    }
  },
});
