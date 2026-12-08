import { describe, expect, it } from "vitest";
import { THEME_FILES } from "./themeFiles.generated";
import {
  applyBanner,
  applyBundles,
  applyCart,
  applyGift,
  applyUpsells,
  cleanBanner,
  cleanBundles,
  cleanGift,
  imageLabPrompt,
  parseThemeJson,
  readBanner,
  readBundles,
  readCart,
  readGift,
  readUpsells,
  storeStats,
  type Json,
} from "./storeTools";

const product = (): Json => ({
  sections: {
    main: {
      type: "main-product",
      settings: {},
      blocks: {
        title: { type: "title", settings: {} },
        price: { type: "price", settings: {} },
        variant_picker: { type: "variant_picker", settings: {} },
        buy_buttons: { type: "buy_buttons", settings: { show_quantity: true } },
        description: { type: "description", settings: {} },
      },
      block_order: ["title", "price", "variant_picker", "buy_buttons", "description"],
    },
  },
  order: ["main"],
});
const order = (t: Json) => (t as { sections: { main: { block_order: string[] } } }).sections.main.block_order;

describe("store tools", () => {
  it("reads theme JSON with Shopify's comment header", () => {
    expect(parseThemeJson('/*\n * auto-generated\n */\n{"a":1}')).toEqual({ a: 1 });
    expect(parseThemeJson("not json")).toBeNull();
    expect(parseThemeJson(undefined)).toBeNull();
  });

  it("sets the announcement bar, adding it when the header has none, and reads it back", () => {
    const group = { type: "header", sections: { header: { type: "header", settings: { menu: "main" } } }, order: ["header"] };
    const banner = cleanBanner({ enabled: true, text: " Black Friday  sale ", link: "/collections/all", background: "#000000", color: "#ffffff", starts: "2026-11-27", ends: "2026-11-20" });
    expect(banner.ends).toBe("2026-11-27"); // never before the start
    const out = applyBanner(group, banner);
    expect((out as { order: string[] }).order).toEqual(["announcement", "header"]);
    expect(readBanner(out)).toEqual(banner);
    expect(readBanner(applyBanner(out, { ...banner, enabled: false })).enabled).toBe(false);
    expect(cleanBanner({ enabled: true, text: "x", link: "javascript:alert(1)", background: "red" })).toMatchObject({ link: "", background: "#111111" });
  });

  it("sets the cart drawer settings and keeps the theme's others", () => {
    const data = { current: { color_accent: "#ff0000", free_shipping_threshold: 0 }, presets: {} };
    const out = applyCart(data, { drawer: true, freeShippingFrom: 499, recommendations: false, paymentIcons: true, deliveryMin: 9, deliveryMax: 5, returnsLine: "30 days" });
    expect(out.current).toMatchObject({ color_accent: "#ff0000", cart_type: "drawer", free_shipping_threshold: 499, cart_upsell: false, delivery_min_days: 5, delivery_max_days: 5 });
    expect(readCart(out)).toMatchObject({ freeShippingFrom: 499, recommendations: false, returnsLine: "30 days" });
  });

  it("adds bundle deals under the variant picker and hides the quantity box; off removes them", () => {
    const bundles = cleanBundles({ enabled: true, heading: "Buy more", tiers: [{ qty: 3, off: 25, title: "3 pack", subtitle: "", badge: "Best value" }, { qty: 1, off: 0, title: "1", subtitle: "", badge: "" }, { qty: 2, off: 15, title: "2 pack", subtitle: "", badge: "" }] });
    expect(bundles.tiers.map((t) => t.qty)).toEqual([1, 2, 3]);
    const on = applyBundles(product(), bundles);
    expect(order(on)).toEqual(["title", "price", "variant_picker", "bundles", "buy_buttons", "description"]);
    expect(readBundles(on)).toEqual(bundles);
    const off = applyBundles(on, { ...bundles, enabled: false });
    expect(order(off)).not.toContain("bundles");
    expect((off as { sections: { main: { blocks: Record<string, { settings: Json }> } } }).sections.main.blocks.buy_buttons.settings.show_quantity).toBe(true);
    expect(cleanBundles({ enabled: true, tiers: [{ qty: 1, off: 0, title: "", subtitle: "", badge: "" }] }).enabled).toBe(false); // one tier is no deal
  });

  it("puts add-ons under the buy button in order, and the gift above it", () => {
    const withUpsells = applyUpsells(product(), [{ productHandle: "case", label: "Add the case" }, { productHandle: "bad handle!", label: "" }, { productHandle: "brush", label: "" }]);
    expect(order(withUpsells)).toEqual(["title", "price", "variant_picker", "buy_buttons", "upsell1", "upsell2", "description"]);
    expect(readUpsells(withUpsells).map((u) => u.productHandle)).toEqual(["case", "brush"]);
    const gift = cleanGift({ enabled: true, productHandle: "travel-case", title: "Free travel case", text: "With 2 or more", minQty: 2 });
    const withGift = applyGift(withUpsells, gift);
    expect(order(withGift).indexOf("gift")).toBe(order(withGift).indexOf("variant_picker") + 1);
    expect(readGift(withGift, 2)).toEqual(gift);
    expect(order(applyGift(withGift, { ...gift, enabled: false }))).not.toContain("gift");
    expect(() => applyGift({ sections: {}, order: [] }, gift)).toThrow("NO_PRODUCT_SECTION");
  });

  it("uses only settings and blocks our theme's sections have", () => {
    const schema = (file: string) => JSON.parse(THEME_FILES[file].split("{% schema %}")[1].split("{% endschema %}")[0]) as { settings?: { id?: string }[]; blocks?: { type: string; settings?: { id?: string }[] }[] };
    const ids = (list?: { id?: string }[]) => (list ?? []).map((x) => x.id).filter(Boolean);
    expect(ids(schema("sections/announcement-bar.liquid").settings)).toEqual(expect.arrayContaining(["text", "link", "color_bg", "color_text", "starts", "ends"]));
    const blocks = schema("sections/main-product.liquid").blocks ?? [];
    expect(ids(blocks.find((b) => b.type === "gift")?.settings)).toEqual(expect.arrayContaining(["product", "title", "text"]));
    expect(ids(blocks.find((b) => b.type === "upsell")?.settings)).toEqual(expect.arrayContaining(["product", "label"]));
    const settings = (JSON.parse(THEME_FILES["config/settings_schema.json"]) as { settings?: { id?: string }[] }[]).flatMap((g) => ids(g.settings));
    expect(settings).toEqual(expect.arrayContaining(["cart_type", "free_shipping_threshold", "cart_upsell", "show_payment_icons", "delivery_min_days", "delivery_max_days", "trust_line_2"]));
  });

  it("counts what the modules did in the orders", () => {
    const stats = storeStats(
      [
        { total: 300, discounts: ["Buy 2, save 15%"], items: [{ productId: "p1", quantity: 2, unitPrice: 150, title: "Pillow" }] },
        { total: 200, discounts: ["Free case"], items: [{ productId: "p1", quantity: 1, unitPrice: 150, title: "Pillow" }, { productId: "p2", quantity: 1, unitPrice: 50, title: "Case" }] },
        { total: 100, discounts: [], items: [{ productId: "p1", quantity: 1, unitPrice: 100, title: "Pillow" }] },
      ],
      { bundleTitles: ["Buy 2, save 15%"], giftTitle: "Free case", upsellProductIds: ["p2"] },
    );
    expect(stats).toMatchObject({ orders: 3, revenue: 600, aov: 200, unitsPerOrder: 1.7, bundleOrders: 1, giftOrders: 1, upsellOrders: 1 });
    expect(stats.top[0]).toEqual({ title: "Pillow", units: 4, revenue: 550 });
  });

  it("asks the image model for the product unchanged, in the chosen style", () => {
    const p = imageLabPrompt("phone", { title: "Silk pillowcase" }, "on a bed with white sheets");
    expect(p).toContain("casual phone photo");
    expect(p).toContain("Keep the product exactly as it is");
    expect(p).toContain("on a bed with white sheets");
  });
});
