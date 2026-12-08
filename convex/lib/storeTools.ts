// Store tools (/dashboard/tools, the Launch site's Tools tab; modeled on Sternify's modules): settings for a store
// that runs our AdSpy theme, written into the theme's own JSON files (convex/storeTools.ts reads and writes them
// with the Admin API). Banners → sections/header-group.json, Cart drawer → config/settings_data.json, Bundles,
// Upsells and Gifts → templates/product.json. Pure: each apply* takes the file's JSON and returns it changed.

export type Json = Record<string, unknown>;
type Block = { type: string; settings: Json; disabled?: boolean };
type Section = { type: string; settings?: Json; blocks?: Record<string, Block>; block_order?: string[]; disabled?: boolean };
type Template = { sections: Record<string, Section>; order: string[] };

export const THEME_FILES_USED = ["config/settings_data.json", "sections/header-group.json", "templates/product.json"] as const;
/** A file only our theme has: how a theme is told apart from Dawn and others. */
export const OUR_THEME_MARK = "snippets/supplier-reviews.liquid";

/** A theme JSON file's content: Shopify puts a /* … *\/ comment at the top of files saved in the theme editor. */
export function parseThemeJson(content: string | undefined): Json | null {
  if (!content) return null;
  try {
    const parsed = JSON.parse(content.replace(/^\uFEFF?\s*\/\*[\s\S]*?\*\/\s*/, "")) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Json) : null;
  } catch {
    return null;
  }
}
export const themeJson = (data: Json) => `${JSON.stringify(data, null, 2)}\n`;
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
const clampInt = (n: unknown, min: number, max: number, fallback = min) => {
  const v = Math.round(Number(n));
  return Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
};
const text = (s: unknown, max: number) => (typeof s === "string" ? s.replace(/\s+/g, " ").trim().slice(0, max) : "");
const HEX = /^#[0-9a-f]{6}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

// ── Banners ───────────────────────────────────────────────────────────────────────────────────────

export type Banner = { enabled: boolean; text: string; link: string; background: string; color: string; starts: string; ends: string };
export const NO_BANNER: Banner = { enabled: false, text: "", link: "", background: "#111111", color: "#ffffff", starts: "", ends: "" };

/** Seasonal designs, like Sternify's banner templates: colors and a starting text the owner changes. */
export const BANNER_PRESETS: { id: string; label: string; month: number; day: number; text: string; background: string; color: string }[] = [
  { id: "christmas", label: "Christmas", month: 12, day: 24, text: "🎄 Christmas deals: order by Dec 18 for delivery before Christmas", background: "#7a1220", color: "#ffffff" },
  { id: "new-year", label: "New Year", month: 12, day: 31, text: "✨ New year, new you: our New Year sale is on", background: "#111827", color: "#facc15" },
  { id: "valentine", label: "Valentine's Day", month: 2, day: 14, text: "❤️ Valentine's gifts they'll love", background: "#be123c", color: "#ffffff" },
  { id: "easter", label: "Easter", month: 4, day: 5, text: "🐣 Easter sale: treat yourself", background: "#fef3c7", color: "#78350f" },
  { id: "mothers-day", label: "Mother's Day", month: 5, day: 10, text: "💐 The perfect gift for mom", background: "#fce7f3", color: "#831843" },
  { id: "summer", label: "Summer sale", month: 6, day: 21, text: "☀️ Summer sale: our best prices of the season", background: "#0ea5e9", color: "#ffffff" },
  { id: "singles-day", label: "Singles' Day", month: 11, day: 11, text: "🛍️ 11.11 Singles' Day deals", background: "#dc2626", color: "#ffffff" },
  { id: "black-friday", label: "Black Friday", month: 11, day: 27, text: "🖤 Black Friday: our biggest sale of the year", background: "#000000", color: "#ffffff" },
  { id: "cyber-monday", label: "Cyber Monday", month: 11, day: 30, text: "⚡ Cyber Monday: last chance for Black Friday prices", background: "#1e1b4b", color: "#a5f3fc" },
  { id: "free-shipping", label: "Free shipping", month: 0, day: 0, text: "🚚 Free shipping on all orders", background: "#111111", color: "#ffffff" },
];

export function cleanBanner(b: Partial<Banner>): Banner {
  const day = (s: unknown) => (typeof s === "string" && DAY.test(s) ? s : "");
  const link = text(b.link, 500);
  const starts = day(b.starts);
  let ends = day(b.ends);
  if (starts && ends && ends < starts) ends = starts;
  return {
    enabled: !!b.enabled && !!text(b.text, 200),
    text: text(b.text, 200),
    link: /^(https?:\/\/|\/)/.test(link) ? link : "",
    background: typeof b.background === "string" && HEX.test(b.background) ? b.background : NO_BANNER.background,
    color: typeof b.color === "string" && HEX.test(b.color) ? b.color : NO_BANNER.color,
    starts,
    ends,
  };
}

const bannerKey = (g: Template) => Object.keys(g.sections ?? {}).find((k) => g.sections[k]?.type === "announcement-bar");

export function readBanner(headerGroup: Json | null): Banner {
  const g = headerGroup as Template | null;
  const key = g ? bannerKey(g) : undefined;
  const s = key ? g!.sections[key] : undefined;
  if (!s) return NO_BANNER;
  const st = s.settings ?? {};
  return cleanBanner({
    enabled: !s.disabled && !!text(st.text, 200),
    text: text(st.text, 200),
    link: typeof st.link === "string" ? st.link : "",
    background: st.color_bg as string,
    color: st.color_text as string,
    starts: st.starts as string,
    ends: st.ends as string,
  });
}

/** The header group with the announcement bar set to `b` (added at the top when the theme has none). */
export function applyBanner(headerGroup: Json, b: Banner): Json {
  const g = clone(headerGroup) as Template;
  g.sections ??= {};
  g.order ??= Object.keys(g.sections);
  let key = bannerKey(g);
  if (!key) {
    key = "announcement";
    g.sections[key] = { type: "announcement-bar", settings: {} };
    g.order = [key, ...g.order.filter((k) => k !== key)];
  }
  const s = g.sections[key];
  s.settings = { ...(s.settings ?? {}), text: b.enabled ? b.text : "", link: b.link, color_bg: b.background, color_text: b.color, starts: b.starts, ends: b.ends };
  delete s.disabled;
  return g as unknown as Json;
}

// ── Cart drawer ──────────────────────────────────────────────────────────────────────────────────

export type CartSettings = { drawer: boolean; freeShippingFrom: number; recommendations: boolean; paymentIcons: boolean; deliveryMin: number; deliveryMax: number; returnsLine: string };

const current = (data: Json | null): Json => ((data?.current && typeof data.current === "object" ? data.current : {}) as Json);

export function readCart(settingsData: Json | null): CartSettings {
  const c = current(settingsData);
  return {
    drawer: c.cart_type !== "page",
    freeShippingFrom: clampInt(c.free_shipping_threshold, 0, 100_000, 0),
    recommendations: c.cart_upsell !== false,
    paymentIcons: c.show_payment_icons !== false,
    deliveryMin: clampInt(c.delivery_min_days, 0, 60, 0),
    deliveryMax: clampInt(c.delivery_max_days, 0, 60, 0),
    returnsLine: text(c.trust_line_2, 120),
  };
}

export function applyCart(settingsData: Json, cart: CartSettings): Json {
  const data = clone(settingsData);
  const max = clampInt(cart.deliveryMax, 0, 60, 0);
  data.current = {
    ...current(data),
    cart_type: cart.drawer ? "drawer" : "page",
    free_shipping_threshold: clampInt(cart.freeShippingFrom, 0, 100_000, 0),
    cart_upsell: !!cart.recommendations,
    show_payment_icons: !!cart.paymentIcons,
    delivery_min_days: Math.min(max, clampInt(cart.deliveryMin, 0, 60, 0)),
    delivery_max_days: max,
    trust_line_2: text(cart.returnsLine, 120),
  };
  return data;
}

// ── Product page: bundles, upsells, gift ─────────────────────────────────────────────────────────────

const mainKey = (t: Template) => Object.keys(t.sections ?? {}).find((k) => t.sections[k]?.type === "main-product");
const blocksOfType = (s: Section, type: string) => (s.block_order ?? []).filter((k) => s.blocks?.[k]?.type === type);

/** Puts `key` in the main section's block order after the last block of the first type in `after` that's there (else before the description). */
function placeBlock(s: Section, key: string, block: Block, after: string[]) {
  s.blocks ??= {};
  s.block_order ??= [];
  s.blocks[key] = block;
  if (s.block_order.includes(key)) return;
  const lastOf = (type: string) => s.block_order!.reduce((at, k, i) => (s.blocks![k]?.type === type && k !== key ? i : at), -1);
  const anchor = after.map(lastOf).find((i) => i >= 0);
  const desc = s.block_order.findIndex((k) => s.blocks![k]?.type === "description");
  const at = anchor !== undefined ? anchor + 1 : desc >= 0 ? desc : s.block_order.length;
  s.block_order.splice(at, 0, key);
}
function dropBlocks(s: Section, keys: string[]) {
  for (const k of keys) delete s.blocks?.[k];
  s.block_order = (s.block_order ?? []).filter((k) => !keys.includes(k));
}
function withMain(template: Json, change: (s: Section) => void): Json {
  const t = clone(template) as Template;
  const key = mainKey(t);
  if (!key) throw new Error("NO_PRODUCT_SECTION");
  change(t.sections[key]);
  return t as unknown as Json;
}

export type BundleTier = { qty: number; off: number; title: string; subtitle: string; badge: string };
export type Bundles = { enabled: boolean; heading: string; tiers: BundleTier[] };

export function cleanBundles(b: Partial<Bundles>): Bundles {
  const tiers = (b.tiers ?? [])
    .slice(0, 3)
    .map((t) => ({ qty: clampInt(t.qty, 1, 10, 1), off: clampInt(t.off, 0, 70, 0), title: text(t.title, 60), subtitle: text(t.subtitle, 80), badge: text(t.badge, 30) }))
    .sort((a, b) => a.qty - b.qty)
    .filter((t, i, all) => all.findIndex((x) => x.qty === t.qty) === i);
  return { enabled: !!b.enabled && tiers.length >= 2 && tiers.some((t) => t.off > 0), heading: text(b.heading, 80), tiers };
}

export function readBundles(product: Json | null): Bundles {
  const t = product as Template | null;
  const key = t ? mainKey(t) : undefined;
  const s = key ? t!.sections[key] : undefined;
  const bk = s ? blocksOfType(s, "bundles")[0] : undefined;
  const st = bk ? s!.blocks![bk].settings : undefined;
  if (!st) return { enabled: false, heading: "", tiers: [] };
  const tiers = [1, 2, 3]
    .map((i) => ({ qty: Number(st[`tier${i}_qty`] ?? 0), off: Number(st[`tier${i}_off`] ?? 0), title: text(st[`tier${i}_title`], 60), subtitle: text(st[`tier${i}_subtitle`], 80), badge: text(st[`tier${i}_badge`], 30) }))
    .filter((x) => x.qty >= 1);
  return cleanBundles({ enabled: !s!.blocks![bk!].disabled, heading: text(st.heading, 80), tiers });
}

/** The bundle cards on the product page (on: shown, quantity box hidden; off: removed, quantity box back). */
export function applyBundles(product: Json, b: Bundles): Json {
  return withMain(product, (s) => {
    const buy = blocksOfType(s, "buy_buttons")[0];
    if (buy) s.blocks![buy].settings = { ...s.blocks![buy].settings, show_quantity: !b.enabled };
    const keys = blocksOfType(s, "bundles");
    if (!b.enabled) return dropBlocks(s, keys);
    const old = keys[0] ? s.blocks![keys[0]].settings : {};
    const settings: Json = { ...old, heading: b.heading, preselect: String(Math.min(b.tiers.length, 2)), unit_price: old.unit_price ?? true };
    [0, 1, 2].forEach((i) => {
      const t = b.tiers[i];
      Object.assign(settings, {
        [`tier${i + 1}_qty`]: t?.qty ?? 0,
        [`tier${i + 1}_off`]: t?.off ?? 0,
        [`tier${i + 1}_title`]: t?.title ?? "",
        [`tier${i + 1}_subtitle`]: t?.subtitle ?? "",
        [`tier${i + 1}_badge`]: t?.badge ?? "",
      });
    });
    dropBlocks(s, keys.slice(1));
    // An existing block keeps its place; a new one goes under the variant picker (or the price).
    placeBlock(s, keys[0] ?? "bundles", { type: "bundles", settings }, ["variant_picker", "price"]);
  });
}

export type Upsell = { productHandle: string; label: string };
export const MAX_UPSELLS = 3;

export function readUpsells(product: Json | null): Upsell[] {
  const t = product as Template | null;
  const key = t ? mainKey(t) : undefined;
  if (!key) return [];
  const s = t!.sections[key];
  return blocksOfType(s, "upsell").map((k) => ({ productHandle: text(s.blocks![k].settings.product, 255), label: text(s.blocks![k].settings.label, 80) })).filter((u) => u.productHandle);
}

/** Add-ons under the buy button ("Add the travel case: 9 €" + Add), each one product of the store at its own price. */
export function applyUpsells(product: Json, upsells: Upsell[]): Json {
  const list = upsells.filter((u) => /^[a-z0-9][a-z0-9-]*$/i.test(u.productHandle)).slice(0, MAX_UPSELLS);
  return withMain(product, (s) => {
    dropBlocks(s, blocksOfType(s, "upsell"));
    // In order, right under the buy button: each new one after the add-ons already placed.
    list.forEach((u, i) => placeBlock(s, `upsell${i + 1}`, { type: "upsell", settings: { product: u.productHandle, label: text(u.label, 80) } }, i ? ["upsell"] : ["buy_buttons"]));
  });
}

export type Gift = { enabled: boolean; productHandle: string; minQty: number; title: string; text: string };
export const NO_GIFT: Gift = { enabled: false, productHandle: "", minQty: 2, title: "", text: "" };

export function cleanGift(g: Partial<Gift>): Gift {
  const handle = text(g.productHandle, 255);
  const ok = /^[a-z0-9][a-z0-9-]*$/i.test(handle);
  return { enabled: !!g.enabled && ok && !!text(g.title, 80), productHandle: ok ? handle : "", minQty: clampInt(g.minQty, 1, 10, 2), title: text(g.title, 80), text: text(g.text, 160) };
}

export function readGift(product: Json | null, minQty = NO_GIFT.minQty): Gift {
  const t = product as Template | null;
  const key = t ? mainKey(t) : undefined;
  const k = key ? blocksOfType(t!.sections[key], "gift")[0] : undefined;
  if (!k) return { ...NO_GIFT, minQty };
  const st = t!.sections[key!].blocks![k].settings;
  return cleanGift({ enabled: true, productHandle: st.product as string, title: st.title as string, text: st.text as string, minQty });
}

/** The free-gift card ("Free travel case with 2 or more" + Add free gift) above the buy button. */
export function applyGift(product: Json, g: Gift): Json {
  return withMain(product, (s) => {
    const keys = blocksOfType(s, "gift");
    if (!g.enabled) return dropBlocks(s, keys);
    dropBlocks(s, keys.slice(1));
    const old = keys[0] ? s.blocks![keys[0]].settings : {};
    placeBlock(s, keys[0] ?? "gift", { type: "gift", settings: { ...old, product: g.productHandle, title: g.title, text: g.text } }, ["bundles", "variant_picker"]);
  });
}

// ── Analytics ────────────────────────────────────────────────────────────────────────────────────

export type ToolOrder = { total: number; items: { productId?: string; quantity: number; unitPrice: number; title: string }[]; discounts: string[] };
export type StoreStats = {
  orders: number;
  revenue: number;
  aov: number;
  unitsPerOrder: number;
  bundleOrders: number;
  giftOrders: number;
  upsellOrders: number;
  top: { title: string; units: number; revenue: number }[];
};

/**
 * What the modules did over the orders read (no customer fields): orders with a bundle deal (a discount the Bundles
 * module made, or 2+ of one product), with the free gift (its discount), and with an add-on (an upsell product next
 * to another product).
 */
export function storeStats(orders: ToolOrder[], tools: { bundleTitles: string[]; giftTitle?: string; upsellProductIds: string[] }): StoreStats {
  const revenue = orders.reduce((s, o) => s + o.total, 0);
  const units = orders.reduce((s, o) => s + o.items.reduce((u, i) => u + i.quantity, 0), 0);
  const has = (o: ToolOrder, titles: string[]) => o.discounts.some((d) => titles.includes(d));
  const top = new Map<string, { title: string; units: number; revenue: number }>();
  for (const o of orders) {
    for (const i of o.items) {
      const key = i.productId ?? i.title;
      const row = top.get(key) ?? { title: i.title, units: 0, revenue: 0 };
      row.units += i.quantity;
      row.revenue += i.quantity * i.unitPrice;
      top.set(key, row);
    }
  }
  const round = (n: number) => Math.round(n * 100) / 100;
  return {
    orders: orders.length,
    revenue: round(revenue),
    aov: orders.length ? round(revenue / orders.length) : 0,
    unitsPerOrder: orders.length ? Math.round((units / orders.length) * 10) / 10 : 0,
    bundleOrders: orders.filter((o) => has(o, tools.bundleTitles) || o.items.some((i) => i.quantity >= 2)).length,
    giftOrders: tools.giftTitle ? orders.filter((o) => has(o, [tools.giftTitle!])).length : 0,
    upsellOrders: orders.filter((o) => o.items.length >= 2 && o.items.some((i) => i.productId && tools.upsellProductIds.includes(i.productId))).length,
    top: [...top.values()].sort((a, b) => b.revenue - a.revenue).slice(0, 5).map((r) => ({ ...r, revenue: round(r.revenue) })),
  };
}

// ── Image Lab ────────────────────────────────────────────────────────────────────────────────────

export const IMAGE_STYLES = {
  lifestyle: { label: "Lifestyle", scene: "being used in a real, everyday setting where people would use it, bright natural light (lifestyle photo)" },
  model: { label: "On a model", scene: "worn or used by an adult model, natural relaxed pose, editorial fashion-catalogue light" },
  phone: { label: "Phone shot", scene: "as a casual phone photo a customer would take at home: slightly imperfect framing, natural indoor light (UGC style)" },
  product: { label: "Product", scene: "on a clean, softly coloured studio background with a gentle shadow (premium online-store hero shot)" },
  brand: { label: "Brand", scene: "in a styled brand campaign scene with matching props and a cohesive colour palette, magazine quality" },
  ad: { label: "Ad", scene: "as a scroll-stopping social media ad visual: bold composition, strong contrast, room at the top for a headline" },
} as const;
export type ImageStyle = keyof typeof IMAGE_STYLES;
export const isImageStyle = (s: unknown): s is ImageStyle => typeof s === "string" && s in IMAGE_STYLES;
export const IMAGE_RATIOS = ["1:1", "4:5", "9:16", "16:9"] as const;
export const MAX_LAB_PHOTOS = 4;
/** Photos a day, by tier (lib/billing.ts byTier). */
export const IMAGE_LAB_RUNS = { admin: 200, paid: 40, trial: 8, free: 0 } as const;

export function imageLabPrompt(style: ImageStyle, product: { title: string; description?: string }, notes?: string): string {
  return [
    `Make a photorealistic product photo: the product in the attached photo, ${IMAGE_STYLES[style].scene}.`,
    "Keep the product exactly as it is in the attached photo: the same shape, colours, materials, parts and proportions. Show it whole.",
    "No text, words, logos, watermarks, badges, prices or brand names anywhere in the image.",
    "People are adults with natural poses. Animals only if the product is for them.",
    `Product: ${product.title.slice(0, 160)}`,
    product.description ? `About it: ${product.description.slice(0, 300)}` : "",
    notes?.trim() ? `The owner's wishes for this photo: ${notes.trim().slice(0, 400)}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}
