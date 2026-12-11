// Real example pages for the template picker (Launch → "Sales page from a link"): each template written once for a made-up demo product,
// so people see a finished page, not only the layout sketch. The demo products are invented (no real brand); the reviews section
// holds placeholder cards, never made-up reviews. Written by templateSamplesAi.ts, kept in the templateSamples table.

import type { PageCategory, PageTemplate } from "./pageTemplates";
import { templateBrief } from "./pageTemplates";
import { writePrompt, type PageProduct } from "./screenPage";

/** An invented demo product per category: the template's first category picks it. */
export const DEMO_PRODUCTS: Record<PageCategory, { title: string; price: number }> = {
  Supplements: { title: "Daily Greens Powder", price: 39 },
  "Food & drink": { title: "Cold Brew Coffee Concentrate", price: 24 },
  Beauty: { title: "Glow Barrier Serum", price: 34 },
  Clothing: { title: "Everyday Comfort Leggings", price: 49 },
  Shoes: { title: "Cloud Walk Sneakers", price: 89 },
  Gadgets: { title: "Heated Neck Massager", price: 79 },
  Home: { title: "Linen Bed Sheet Set", price: 99 },
  Pets: { title: "Calming Donut Dog Bed", price: 45 },
};

export function demoProduct(t: PageTemplate): PageProduct {
  const d = DEMO_PRODUCTS[t.categories[0]];
  return { title: d.title, url: "#buy", images: [], price: { amount: d.price, currency: "EUR" } };
}

/** What the sample's notes tell the AI. */
export const SAMPLE_NOTES =
  "This is a SAMPLE page for a template gallery, for an invented demo product: write it in English, with no real brand's name, and no countdowns or fake urgency. " +
  "Every proof section that would need real facts (experts, awards, studies, statistics, press, founder, guarantee) is left out or kept to plain product claims. " +
  "For the reviews section draw three review-shaped cards with grey placeholder lines, each labelled \"Your real customer reviews appear here\": no invented reviews, names or ratings. " +
  "Use placeholder photos (the usual placehold.co ones with a short description) for every picture. Every buy button links to #buy.";

/** The prompt for a template's sample page. */
export function samplePrompt(t: PageTemplate): string {
  return writePrompt(t.kind, [demoProduct(t)], SAMPLE_NOTES, "", templateBrief(t));
}
