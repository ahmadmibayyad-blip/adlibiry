// A drawing of each page template for the template picker (Launch → "Sales page from a link"): its sections as simple blocks, in
// order, in the template's own colours. A layout sketch, not the finished page: the AI writes the real text and picks the photos.

import type { PageTemplate } from "./pageTemplates";

export type PreviewBlock = "bar" | "hero" | "strip" | "reasons" | "cards" | "tiles" | "compare" | "buy" | "faq" | "reviews" | "steps" | "story" | "banner" | "footer" | "text";

export type Palette = { bg: string; soft: string; text: string; accent: string; accent2: string; dark?: boolean; serif?: boolean; round?: boolean; narrow?: boolean };

const P = (bg: string, soft: string, text: string, accent: string, more: Partial<Palette> = {}): Palette => ({ bg, soft, text, accent, accent2: accent, round: true, ...more });

/** Colours and shapes per template, read from each one's `look` text. */
export const PALETTES: Record<string, Palette> = {
  "proof-listicle": P("#f7f0e3", "#eadfc9", "#1b1b1b", "#0f6b6b"),
  "tested-listicle": P("#ffffff", "#fdebd9", "#111111", "#f26a1b"),
  "coupon-listicle": P("#ffffff", "#fff3b8", "#14323a", "#0e6e6e", { narrow: true }),
  "square-listicle": P("#ffffff", "#e9efeb", "#2d3d37", "#ff6f61", { serif: true, round: false }),
  "device-product": P("#f7f5ff", "#e8e3fa", "#222233", "#3b2f9e"),
  "ritual-product": P("#ffffff", "#efece5", "#1d2433", "#1f4e9c", { serif: true }),
  "colour-product": P("#ffe3d1", "#ffcdb2", "#111111", "#ff6f5e"),
  "night-product": P("#ffffff", "#eef0f4", "#14183a", "#1a2a6c", { serif: true, accent2: "#d4b36a" }),
  "bright-product": P("#ffffff", "#ffe0ee", "#14214d", "#ff5fa2", { accent2: "#ffd53d" }),
  "fit-product": P("#f4efe4", "#d9e3d0", "#2b2b2b", "#7f9a70"),
  "bestseller-product": P("#ffffff", "#e9f0ff", "#222222", "#1f5bff", { accent2: "#ffd400", round: false }),
  "menswear-product": P("#ffffff", "#ececec", "#000000", "#1b2a4a", { round: false }),
  "longform-advertorial": P("#ffffff", "#dcf4ec", "#222222", "#2e8c74", { round: false }),
  "quiz-advertorial": P("#faf6ee", "#f0e1de", "#2c2c2c", "#c98b8b", { serif: true }),
  "bold-homepage": P("#f4f3f0", "#e3e1da", "#111111", "#2447ff", { accent2: "#ff8a00", round: false }),
  "sunny-homepage": P("#ffe9d6", "#fff1b0", "#3a1f3f", "#7a2e7a"),
  "film-homepage": P("#1c1c1e", "#2c2c30", "#f2f2f2", "#ff7a1a", { dark: true }),
};

const FALLBACK: Palette = P("#ffffff", "#f0f0f0", "#222222", "#4f46e5");
export const paletteFor = (id: string): Palette => PALETTES[id] ?? FALLBACK;

// First match wins. The sections are plain sentences ("Buy box with quantity breaks and accordions"), so words decide.
const RULES: [RegExp, PreviewBlock][] = [
  [/footer/i, "footer"],
  [/\b(offer|sale|announcement) bar|ticker|marquee|strip|ribbon|service bar|sticky (sale|buy|section)/i, "strip"],
  [/\bhero|masthead|film-still|half-width portrait/i, "hero"],
  [/\bbuy box|sale card|coupon card|closing (sale|band)|offer cards|pack offer|buy button/i, "buy"],
  [/comparison|compare|this or the usual|cost (table|card)|striped/i, "compare"],
  [/\bfaq|common questions|questions grid/i, "faq"],
  [/review|reels|customer (clips|videos|photos)|testimonial/i, "reviews"],
  [/numbered reasons|\breasons\b|three reasons|ringed numbers/i, "reasons"],
  [/steps|how it works|how to use|routine|timeline|day by day|stage/i, "steps"],
  [/tiles|pills|categories/i, "tiles"],
  [/cards|benefit|ingredient|chips|outcomes|figures|best sellers|picks|products|carousel|spotlight|spec/i, "cards"],
  [/photo band|lifestyle|full-width photo|colour-block|banner|results band|marquee/i, "banner"],
  [/story|founder|about|why we made|who it's for|signs/i, "story"],
];

/** The blocks of a template's sections, top to bottom. */
export function previewBlocks(sections: string[]): PreviewBlock[] {
  return sections.map((s) => RULES.find(([re]) => re.test(s))?.[1] ?? "text");
}

export const previewOf = (t: PageTemplate) => ({ palette: paletteFor(t.id), blocks: previewBlocks(t.sections) });
