import { describe, expect, it } from "vitest";
import {
  adLink,
  cleanDates,
  startedIn,
  adLibrarySearchUrl,
  adMatchesWords,
  adShowsOffer,
  parseKeywords,
  inventedName,
  pictureMatch,
  catalogueSignals,
  dailyOfferPhrases,
  isDefaultVendor,
  mergeStores,
  morePhrases,
  shortProductName,
  sourcingAppsIn,
  storeType,
  filterStores,
  groupByStore,
  DAILY_COUNTRIES,
  DAILY_OFFERS,
  OFFER_COUNTRIES,
  OFFER_IDS,
  OFFERS,
  productHandle,
  readShopifyProduct,
  readShopMeta,
  researchAdsPerCountry,
  researchUrls,
  searchKey,
  scalingScore,
  searchLanguage,
  storeTrend,
  topProductNames,
  searchPhrases,
  shortError,
  storeHost,
  toSearchAd,
  type FoundStore,
  type StoreType,
} from "./offerSearch";

const DAY = 86_400_000;
const NOW = Date.parse("2026-10-12T12:00:00Z");

describe("Offer Search", () => {
  it("searches the offer in the country's language, with the user's extra words", () => {
    // Up to three short forms dropshippers actually write, searched as exact phrases.
    expect(searchPhrases({ offer: "bxgy", country: "nl" })).toEqual(["2+1 gratis", "1+1 gratis", "3 halen 2 betalen"]);
    expect(searchPhrases({ offer: "bxgy", country: "dk" })).toEqual(["1+1 gratis", "2+1 gratis", "køb 2 få 1 gratis"]);
    expect(searchPhrases({ offer: "free_shipping", country: "DE", extra: " hund " })).toEqual(["kostenloser Versand hund", "gratis Versand hund", "versandkostenfrei hund"]);
    expect(searchPhrases({ offer: "percent", country: "US" })).toEqual(["50% off", "40% off", "60% off"]);
    // A country we don't list falls back to English; the user's own phrase wins.
    expect(searchPhrases({ offer: "free_gift", country: "GB" })).toEqual(["free gift"]);
    expect(searchPhrases({ offer: "bxgy", country: "SE", custom: "  3 för 2  ", extra: "katt" })).toEqual(["3 för 2 katt"]);
    // Every offer has phrases in every language our countries use.
    for (const id of OFFER_IDS) for (const c of Object.values(OFFER_COUNTRIES)) expect(OFFERS[id].phrases[c.lang].length, `${id} ${c.lang}`).toBeGreaterThan(0);
  });

  it("gives the daily import one phrase per offer in the country's language", () => {
    expect(dailyOfferPhrases("se")).toEqual([
      { offer: "bxgy", phrase: "1+1 gratis" },
      { offer: "percent", phrase: "50% rabatt" },
      { offer: "free_shipping", phrase: "fri frakt" },
      { offer: "free_gift", phrase: "gratis present" },
      { offer: "multibuy", phrase: "köp fler spara mer" },
    ]);
  });

  it("caches by country and phrases, whatever their order or case", () => {
    expect(searchKey("dk", ["Køb 2", "gratis fragt"])).toBe(searchKey("DK", ["gratis fragt", "køb 2"]));
    expect(searchKey("DK", ["køb 2"])).not.toBe(searchKey("SE", ["køb 2"]));
    // Exact phrase, so "2+1 gratis" doesn't match every ad that just says "gratis".
    expect(adLibrarySearchUrl("dk", "køb 2 få 1")).toContain("country=DK&q=%22k%C3%B8b+2+f%C3%A5+1%22");
    expect(adLibrarySearchUrl("dk", "køb 2 få 1")).toContain("search_type=keyword_exact_phrase");
  });

  it("reads the Ad Library scraper's rows, and skips error rows", () => {
    const ad = toSearchAd({
      ad_archive_id: "123",
      page_id: "999",
      page_name: "PawTech",
      start_date: (NOW - 40 * DAY) / 1000,
      collation_count: 4,
      snapshot: {
        title: "{{product.name}}",
        body: { text: "Køb 2 få 1 GRATIS i dag 🐾" },
        link_url: "https://l.facebook.com/l.php?u=https%3A%2F%2Fwww.pawtech.dk%2Fproducts%2Fbilsaede%3Ffbclid%3Dabc",
        cards: [{ title: "Hundesæde til bilen", original_image_url: "https://img/1.jpg" }],
      },
    });
    expect(ad).toEqual({
      id: "123", pageId: "999", pageName: "PawTech", link: "https://www.pawtech.dk/products/bilsaede",
      headline: "Hundesæde til bilen", body: "Køb 2 få 1 GRATIS i dag 🐾", image: "https://img/1.jpg", startMs: NOW - 40 * DAY, copies: 4,
    });
    expect(toSearchAd({ error: "Maximum charged results option must be atleast 10" })).toBeNull();
    expect(adLink("not a url")).toBe("");
  });

  it("groups the ads by store, busiest first, with their offers", () => {
    const ad = (id: string, link: string, body: string, daysAgo: number, copies = 1) => ({ id, pageName: "Adv " + link.split("/")[2], link, headline: "", body, startMs: NOW - daysAgo * DAY, copies });
    const stores = groupByStore(
      [
        ad("1", "https://www.pawtech.dk/products/seat", "Køb 2 få 1 gratis", 40, 3),
        ad("2", "https://pawtech.dk/products/seat", "Gratis fragt i dag", 12),
        ad("2", "https://pawtech.dk/products/seat", "duplicate row", 12),
        ad("3", "https://helysta.dk/products/pude", "50% rabat – kun i dag", 90),
        ad("4", "https://www.facebook.com/somepage", "Køb 2 få 1 gratis", 5),
        ad("5", "", "no link", 5),
      ],
      NOW,
    );
    expect(stores.map((s) => s.host)).toEqual(["pawtech.dk", "helysta.dk"]);
    expect(stores[0]).toMatchObject({ ads: 2, copies: 4, oldestDays: 40, productPaths: ["/products/seat"], advertisers: ["Adv www.pawtech.dk", "Adv pawtech.dk"] });
    expect(stores[0].offers.map((o) => o.label)).toEqual(expect.arrayContaining(["Buy 2 get 1", "Free shipping"]));
    expect(stores[1]).toMatchObject({ ads: 1, oldestDays: 90 });
    expect(stores[1].sample[0].offers).toContain("50% off");
    expect(storeHost("https://instagram.com/x")).toBeNull();
  });
});

describe("Offer Search store details", () => {
  it("reads the EU reach from the ad details, and adds it up per store with its most linked products first", () => {
    expect(toSearchAd({ ad_archive_id: "9", snapshot: {}, aaa_info: { eu_total_reach: 12_500 } })).toMatchObject({ reach: 12_500 });
    expect(toSearchAd({ ad_archive_id: "9", snapshot: {} })).not.toHaveProperty("reach");
    const ad = (id: string, link: string, reach?: number) => ({ id, pageName: "Paw", link, headline: "", body: "", startMs: NOW - DAY, copies: 1, ...(reach ? { reach } : {}) });
    const [store] = groupByStore(
      [
        ad("1", "https://pawtech.dk/products/bowl", 1000),
        ad("2", "https://pawtech.dk/collections/all/products/seat?variant=1", 2500),
        ad("3", "https://pawtech.dk/products/seat/"),
      ],
      NOW,
    );
    expect(store).toMatchObject({ reach: 3500, productPaths: ["/products/seat", "/products/bowl"] });
    expect(groupByStore([ad("4", "https://helysta.dk/")], NOW)[0]).not.toHaveProperty("reach");
    expect(productHandle("/collections/x/products/Seat-Cover")).toBe("seat-cover");
    expect(productHandle("/pages/about")).toBeNull();
  });

  it("knows a Shopify store by its /meta.json and reads a product's price, compare-at price and photo", () => {
    expect(readShopMeta({ myshopify_domain: "x.myshopify.com", currency: "DKK", country: "DK" })).toEqual({ currency: "DKK", country: "DK" });
    expect(readShopMeta({ myshopify_domain: "x.myshopify.com", published_products_count: 595 })).toEqual({ products: 595 });
    expect(readShopMeta({ name: "not shopify" })).toBeNull();
    expect(readShopMeta(null)).toBeNull();
    const product = { product: { title: " Hundesæde ", variants: [{ price: "299.00", compare_at_price: "599.00" }], image: { src: "//cdn.shopify.com/s/files/seat.jpg" } } };
    expect(readShopifyProduct(product, "pawtech.dk", "seat")).toEqual({
      handle: "seat",
      url: "https://pawtech.dk/products/seat",
      title: "Hundesæde",
      price: 299,
      compareAt: 599,
      image: "https://cdn.shopify.com/s/files/seat.jpg",
    });
    // A compare-at price no higher than the price isn't a discount.
    expect(readShopifyProduct({ product: { title: "Bowl", variants: [{ price: "99", compare_at_price: "99" }] } }, "pawtech.dk", "bowl")).toEqual({
      handle: "bowl",
      url: "https://pawtech.dk/products/bowl",
      title: "Bowl",
      price: 99,
    });
    expect(readShopifyProduct({ errors: "Not Found" }, "pawtech.dk", "gone")).toBeNull();
  });

  it("filters and sorts the stores the way the page's dropdowns ask", () => {
    const store = (host: string, ads: number, oldestDays: number, extra: Partial<FoundStore> = {}): FoundStore => ({
      host, advertisers: [], ads, copies: ads, oldestDays, offers: [], productPaths: [], sample: [], ...extra,
    });
    const stores = [store("a.dk", 9, 10, { shopify: true, country: "DK" }), store("b.dk", 2, 160, { reach: 90_000, country: "DK" }), store("c.se", 5, 40, { shopify: true, reach: 1000, country: "SE" })];
    expect(filterStores(stores, {}).map((s) => s.host)).toEqual(["a.dk", "c.se", "b.dk"]);
    expect(filterStores(stores, { sort: "days" }).map((s) => s.host)).toEqual(["b.dk", "c.se", "a.dk"]);
    expect(filterStores(stores, { sort: "reach" }).map((s) => s.host)).toEqual(["b.dk", "c.se", "a.dk"]);
    expect(filterStores(stores, { shopifyOnly: true, minAds: 6 }).map((s) => s.host)).toEqual(["a.dk"]);
    expect(filterStores(stores, { minDays: 30, country: "SE" }).map((s) => s.host)).toEqual(["c.se"]);
    // The page's list is left as it was.
    expect(stores.map((s) => s.host)).toEqual(["a.dk", "b.dk", "c.se"]);
  });

  it("filters stores by impressions (EU reach)", () => {
    const st = (host: string, reach?: number): FoundStore => ({ host, advertisers: [], ads: 1, copies: 1, oldestDays: 1, offers: [], productPaths: [], sample: [], ...(reach ? { reach } : {}) });
    const stores = [st("a.dk", 900), st("b.dk", 12_000), st("c.dk", 250_000), st("d.dk")];
    expect(filterStores(stores, { minReach: 10_000, sort: "reach" }).map((s) => s.host)).toEqual(["c.dk", "b.dk"]);
    expect(filterStores(stores, { minReach: 0 })).toHaveLength(4);
  });

  it("asks Meta for ads that started in the chosen days, and keeps those searches apart", () => {
    const url = new URL(adLibrarySearchUrl("DK", "2 for 1", true, { from: "2026-11-01", to: "2026-11-30" }));
    expect(url.searchParams.get("start_date[min]")).toBe("2026-11-01");
    expect(url.searchParams.get("start_date[max]")).toBe("2026-11-30");
    expect(new URL(adLibrarySearchUrl("DK", "2 for 1")).searchParams.has("start_date[min]")).toBe(false);
    expect(searchKey("DK", ["a"], { from: "2026-11-01" })).not.toBe(searchKey("DK", ["a"]));
    expect(searchKey("DK", ["a"], {})).toBe(searchKey("DK", ["a"]));
  });

  it("cleans the dates and keeps ads that started inside them", () => {
    const now = Date.parse("2026-12-10T12:00:00Z");
    expect(cleanDates("2026-11-30", "2026-11-01", now)).toEqual({ from: "2026-11-01", to: "2026-11-30" });
    expect(cleanDates("nope", "2027-01-01", now)).toEqual({ to: "2026-12-10" });
    expect(cleanDates("2026-02-31", undefined, now)).toEqual({});
    const dates = { from: "2026-11-01", to: "2026-11-30" };
    expect(startedIn({ startMs: Date.parse("2026-11-30T23:00:00Z") }, dates)).toBe(true);
    expect(startedIn({ startMs: Date.parse("2026-12-01T00:00:00Z") }, dates)).toBe(false);
    expect(startedIn({ startMs: Date.parse("2026-10-31T23:59:00Z") }, dates)).toBe(false);
    expect(startedIn({}, dates)).toBe(true);
    expect(startedIn({ startMs: 1 }, undefined)).toBe(true);
  });

  it("searches Finland in Finnish and the Gulf in Arabic, and keeps the daily research on the original offers and countries", () => {
    expect(searchPhrases({ offer: "percent", country: "fi" })[0]).toBe("50% alennus");
    expect(searchLanguage("SA")).toBe("Arabic");
    expect(searchPhrases({ offer: "cod", country: "AE" })[0]).toBe("الدفع عند الاستلام");
    expect(OFFER_IDS).toEqual(expect.arrayContaining(["half_price", "flash", "cod"]));
    expect(DAILY_OFFERS).toHaveLength(5);
    expect(DAILY_COUNTRIES).not.toContain("AE");
    expect(dailyOfferPhrases("AE")).toHaveLength(5);
  });

  it("shares the daily research out over the countries, every offer in each", () => {
    expect(researchAdsPerCountry(1000, 16)).toBe(63);
    expect(researchAdsPerCountry(50, 16)).toBe(10);
    expect(researchAdsPerCountry(1000, 0)).toBe(0);
    const urls = researchUrls("dk");
    expect(urls).toHaveLength(DAILY_OFFERS.length);
    expect(decodeURIComponent(urls[2].replace(/\+/g, " "))).toContain('q="gratis fragt"');
  });
});

describe("shortError", () => {
  it("keeps the message and drops Convex's prefix, request id and stack", () => {
    const raw = [
      'Uncaught Error: Apify 403: { "error": { "type": "platform-feature-disabled", "message": "Monthly usage hard limit exceeded" } }',
      "    at startRun (../../convex/apify.ts:124:20)",
      "    at async handler (../../convex/apify.ts:212:18)",
    ].join("\n");
    expect(shortError(raw)).toBe('Apify 403: { "error": { "type": "platform-feature-disabled", "message": "Monthly usage hard limit exceeded" } }');
    expect(shortError("[CONVEX A(apify:startTrackedRun)] [Request ID: abc123] Server Error Uncaught Error: boom at async x")).toBe("boom");
    expect(shortError("plain message")).toBe("plain message");
  });

  it("keeps only ads that show the offer searched for", () => {
    const ad = (headline: string, body = "") => ({ id: "1", pageName: "P", link: "https://x.nl/", headline, body, copies: 1 });
    expect(adShowsOffer(ad("Tijdelijk 2+1 GRATIS"), "bxgy", ["2+1 gratis"])).toBe(true);
    expect(adShowsOffer(ad("3 voor 2!"), "bxgy", ["2+1 gratis"])).toBe(true); // "3 for 2" is the same deal
    expect(adShowsOffer(ad("3 halen, 2 betalen — alleen vandaag"), "bxgy", ["3 halen 2 betalen"])).toBe(true); // the searched words
    expect(adShowsOffer(ad("GoudTour komt naar Oostersportpark!", "Gratis entree"), "bxgy", ["2+1 gratis"])).toBe(false);
    expect(adShowsOffer(ad("Nu 50% korting"), "percent", ["50% korting"])).toBe(true);
    expect(adShowsOffer(ad("Gratis verzending"), "percent", ["50% korting"])).toBe(false);
    // The user's own words: the ad has to contain them.
    expect(adShowsOffer(ad("Wasstrips voor maar €0,21"), null, ["wasstrips"])).toBe(true);
    expect(adShowsOffer(ad("Something else"), null, ["wasstrips"])).toBe(false);
  });

  const base = { advertisers: ["X"], ads: 3, copies: 3, oldestDays: 100, offers: [], productPaths: [], sample: [] };

  it("types a hero store", () => {
    expect(storeType({ ...base, host: "moobalm.store", shopify: true, catalogue: 6, productTypes: 0, onSaleShare: 0.83, apps: ["Judge.me"] })).toEqual({
      score: 1, likely: true, type: "hero", reasons: ["6 products", "83% on sale"],
    });
  });

  it("types a niche dropship store", () => {
    expect(
      storeType({ ...base, host: "relivex.nl", shopify: true, catalogue: 47, productTypes: 4, onSaleShare: 0.74, tmShare: 0.62, apps: ["Loox", "Ali Reviews", "Parcel Panel"] }),
    ).toEqual({ score: 3, likely: true, type: "niche", reasons: ["47 products", "4 types", "74% on sale", "Loox, Ali Reviews, Parcel Panel", "™ titles"] });
  });

  it("types a general store", () => {
    const vahlery = storeType({
      ...base, host: "vahlery.de", shopify: true, catalogue: 224, productTypes: 10, onSaleShare: 0.81,
      offers: [{ label: "Limited time", count: 2 }], products: [{ handle: "h", url: "u", title: "t", price: 24, compareAt: 48 }],
    });
    expect(vahlery).toMatchObject({ type: "general", likely: true, score: 3 });
    expect(vahlery.reasons).toEqual(["224 products", "10 types", "81% on sale", "Urgency ads", "−50%"]);
  });

  it("keeps brands and retailers out", () => {
    expect(storeType({ ...base, host: "gymshark.com", shopify: true, catalogue: 1018, productTypes: 53, onSaleShare: 0.33 })).toMatchObject({ type: "brand", likely: false });
    expect(storeType({ ...base, host: "etos.nl" })).toEqual({ score: 0, likely: false, type: "brand", reasons: [] });
    expect(storeType({ ...base, host: "nike.com", shopify: true, catalogue: 5 })).toEqual({ score: 0, likely: false, type: "brand", reasons: ["Big brand"] });
  });

  it("types a store from what could be read", () => {
    // Middo: its products.json was empty, only the store's count and its apps were read.
    expect(storeType({ ...base, host: "middo.nl", shopify: true, catalogue: 595, apps: ["Parcel Panel", "DSers"], offers: [{ label: "Limited time", count: 4 }] })).toMatchObject({
      type: "general", likely: true, score: 4,
    });
  });

  it("counts a sourcing app double, a default vendor and an AliExpress match", () => {
    const raw = storeType({ ...base, host: "rawresolve.com", shopify: true, catalogue: 9, productTypes: 0, onSaleShare: 0.2, defaultVendor: true, apps: ["DSers"] });
    expect(raw).toMatchObject({ type: "hero", score: 3 });
    expect(raw.reasons).toEqual(["9 products", "DSers", "default vendor"]);
    const matched = storeType({
      ...base, host: "petcura.nl", shopify: true, catalogue: 7, productTypes: 2,
      products: [{ handle: "h", url: "u", title: "t", price: 44.9, sourcing: { price: 6.4, url: "https://a/1", title: "x", markup: 7.6 } }],
    });
    expect(matched.reasons).toContain("On AliExpress ×7.6");
    expect(matched.score).toBe(1);
  });

  it("reads a catalogue's types, sale share, ™ titles and default vendor", () => {
    const p = (type: string, price: string, compareAt: string | null, title = "Seat", vendor = "Pawtech") => ({ product_type: type, title, vendor, variants: [{ price, compare_at_price: compareAt }] });
    expect(
      catalogueSignals([p("Pet", "299", "499", "Seat™"), p("Pet", "99", "199"), p("Toys", "50", null, "Ball", "Mijn winkel"), p("", "10", "10")]),
    ).toEqual({ productTypes: 2, onSaleShare: 0.5, tmShare: 0.25, defaultVendor: true });
    expect(catalogueSignals([])).toEqual({});
    expect(catalogueSignals("nope")).toEqual({});
  });

  it("finds sourcing apps in a page's code", () => {
    expect(sourcingAppsIn('<script src="https://cdn.dsers.com/x.js"></script><div class="sell-the-trend"></div>')).toEqual(["DSers", "Sell The Trend"]);
    expect(sourcingAppsIn("<html>nothing</html>")).toEqual([]);
    expect(isDefaultVendor(" Mijn winkel ")).toBe(true);
    expect(isDefaultVendor("RawResolve")).toBe(false);
  });

  it("has a second set of phrases for every offer and language", () => {
    for (const id of OFFER_IDS) for (const c of Object.values(OFFER_COUNTRIES)) expect(OFFERS[id].more[c.lang].length, `${id} ${c.lang}`).toBeGreaterThan(0);
    expect(morePhrases("bxgy", "NL")).toEqual(["tijdelijk 1+1", "3 voor 2", "alleen vandaag 1+1"]);
    // None repeats the first search's phrases.
    for (const id of OFFER_IDS) for (const c of Object.values(OFFER_COUNTRIES)) for (const p of OFFERS[id].more[c.lang]) expect(OFFERS[id].phrases[c.lang]).not.toContain(p);
  });

  it("shortens a product title to something to search for", () => {
    expect(shortProductName("ReliveX™ Magnetische Inlegzolen | Verlies Gewicht bij ELKE STAP", "ReliveX")).toBe("Magnetische Inlegzolen");
    expect(shortProductName("Wijnkoeler – Geen Lauwe Wijn Meer")).toBe("Wijnkoeler");
    expect(shortProductName("Happy Brain - Premium nootropic supplement (1+1 gratis)", "HappySupps")).toBe("Happy Brain");
    expect(shortProductName("VitaBoost PowerVest™ Behaal Direct resultaat, Boost je Energie")).toBe("VitaBoost PowerVest Behaal Direct");
  });

  it("merges a second run's stores into the first", () => {
    const st = (host: string, ads: number, offers: FoundStore["offers"] = []): FoundStore => ({ ...base, host, ads, copies: ads, offers });
    const merged = mergeStores([st("a.nl", 2, [{ label: "Buy 2 get 1", count: 2 }])], [st("a.nl", 3, [{ label: "Buy 2 get 1", count: 1 }, { label: "Limited time", count: 1 }]), st("b.nl", 1)]);
    expect(merged.map((s) => [s.host, s.ads, s.copies])).toEqual([["a.nl", 5, 5], ["b.nl", 1, 1]]);
    expect(merged[0].offers).toEqual([{ label: "Buy 2 get 1", count: 3 }, { label: "Limited time", count: 1 }]);
    expect(mergeStores([st("a.nl", 2)], [st("b.nl", 1)], 1).map((s) => s.host)).toEqual(["a.nl"]);
  });

  it("scores how fast a store is scaling: new ads, clones, reach and ad count; old ads only lose points", () => {
    const st = (o: Partial<FoundStore>): FoundStore => ({ ...base, host: "x.nl", ...o });
    // 6 new ads in 2 weeks, cloned twice over, 50k reach: scaling.
    const hot = st({ ads: 8, copies: 14, reach: 50_000, oldestDays: 20, freshAds: 6 });
    expect(scalingScore(hot)).toBe(12 + 6 + 12 + 8);
    expect(storeTrend(hot)).toEqual({ isNew: true, scaling: true, stale: false });
    // 20 ads that all started over six months ago and nothing new: stale, not scaling.
    const old = st({ ads: 20, copies: 20, oldestDays: 400 });
    expect(scalingScore(old)).toBe(0);
    expect(storeTrend(old)).toEqual({ isNew: false, scaling: false, stale: true });
    // A single young ad is not "new" yet; one ad can't scale.
    expect(storeTrend(st({ ads: 1, copies: 1, oldestDays: 5, freshAds: 1 }))).toEqual({ isNew: false, scaling: false, stale: false });
    // Without reach (outside the EU) five new ads and clones are enough.
    expect(storeTrend(st({ ads: 10, copies: 15, oldestDays: 30, freshAds: 5 })).scaling).toBe(true);
  });

  it("sorts the scaling stores first, and within a store type by scaling before reach", () => {
    const st = (host: string, o: Partial<FoundStore>): FoundStore => ({ ...base, host, ads: 5, copies: 5, dropship: { score: 2, likely: true, type: "niche", reasons: [] }, ...o });
    const stores = [st("old.nl", { oldestDays: 300, reach: 900_000 }), st("hot.nl", { oldestDays: 10, freshAds: 5, reach: 2_000 })];
    expect(filterStores(stores, { sort: "scaling" }).map((s) => s.host)).toEqual(["hot.nl", "old.nl"]);
    expect(filterStores(stores, { sort: "dropship" }).map((s) => s.host)).toEqual(["hot.nl", "old.nl"]);
  });

  it("counts new ads per store, and adds them up when more stores are found", () => {
    const ad = (id: string, daysAgo: number) => ({ id, pageName: "P", link: "https://hot.dk/products/a", headline: "", body: "", startMs: NOW - daysAgo * DAY, copies: 1 });
    const [store] = groupByStore([ad("1", 2), ad("2", 14), ad("3", 15), ad("4", 90)], NOW);
    expect(store.freshAds).toBe(2);
    expect(groupByStore([ad("5", 60)], NOW)[0]).not.toHaveProperty("freshAds");
    const merged = mergeStores([{ ...base, host: "a.nl", freshAds: 2 }], [{ ...base, host: "a.nl", freshAds: 3 }]);
    expect(merged[0].freshAds).toBe(5);
  });

  it("picks the made-up product names of the best likely stores, one each", () => {
    const st = (host: string, brand: string, title: string | undefined, type: StoreType): FoundStore => ({
      ...base, host, advertisers: [brand], dropship: { score: 3, likely: type !== "brand", type, reasons: [] },
      ...(title ? { products: [{ handle: "p", url: "https://x/p", title }] } : {}),
    });
    const stores = [
      st("a.nl", "ReliveX", "PowerVest™ compressie vest | ReliveX", "hero"),
      st("b.nl", "Other", "powervest™ vest", "niche"),
      st("c.nl", "Glowora", "Zonder naam vest", "niche"),
      st("d.nl", "Etos", "BrandThing™ crème", "brand"),
      st("e.nl", "Moo", "HandyBelt® riem", "general"),
    ];
    // PowerVest once, no name for c, the brand store left out.
    expect(topProductNames(stores)).toEqual(["PowerVest", "HandyBelt"]);
    expect(topProductNames(stores, 1)).toEqual(["PowerVest"]);
    expect(topProductNames([])).toEqual([]);
  });

  it("skips ads that link to marketplaces, big retailers, software and social pages", () => {
    for (const link of ["https://www.amazon.de/dp/B0", "https://amazon.co.uk/x", "https://www.ebay.com/itm/1", "https://nl.aliexpress.com/item/1", "https://www.temu.com/x", "https://www.zalando.nl/", "https://www.shopify.com/free-trial", "https://www.booking.com/hotel", "https://linktr.ee/x", "https://wa.me/4512345678"]) {
      expect(storeHost(link), link).toBeNull();
    }
    // A store whose name merely contains a blocked word is kept.
    expect(storeHost("https://myamazonfinds.com/products/x")).toBe("myamazonfinds.com");
    expect(storeHost("https://primitivtlab.dk/")).toBe("primitivtlab.dk");
  });

  it("puts likely dropshippers first by type, then by reach", () => {
    const st = (host: string, ads: number, reach: number, type: StoreType): FoundStore => ({
      ...base, host, ads, copies: ads, reach, dropship: { score: 2, likely: type !== "brand", type, reasons: [] },
    });
    const stores = [st("etos.nl", 50, 1_000_000, "brand"), st("glowora.nl", 5, 99, "niche"), st("moobalm.store", 7, 10, "hero"), st("relivex.nl", 5, 500, "niche")];
    expect(filterStores(stores, { sort: "dropship" }).map((s) => s.host)).toEqual(["moobalm.store", "relivex.nl", "glowora.nl", "etos.nl"]);
    // Brands and retailers are left out; most ads first.
    expect(filterStores(stores, { likelyOnly: true }).map((s) => s.host)).toEqual(["moobalm.store", "glowora.nl", "relivex.nl"]);
    expect(filterStores(stores, { type: "niche" }).map((s) => s.host)).toEqual(["glowora.nl", "relivex.nl"]);
  });

  it("searches a product's words loosely, not as an exact phrase", () => {
    const url = decodeURIComponent(adLibrarySearchUrl("de", "magnetische einlegesohlen", false).replace(/\+/g, " "));
    expect(url).toContain("q=magnetische einlegesohlen&search_type=keyword_unordered");
    expect(url).not.toContain('"');
  });

  it("keeps ads with most of a keyword's words", () => {
    const ad = (body: string) => ({ headline: "", body });
    const words = ["magnetische einlegesohlen", "abnehm einlagen"];
    expect(adMatchesWords(ad("Die neuen magnetischen Sohlen!"), words)).toBe(false); // "magnetischen" isn't "magnetische"
    expect(adMatchesWords(ad("Magnetische Einlegesohlen – 50% Rabatt"), words)).toBe(true);
    expect(adMatchesWords(ad("Einlegesohlen für jeden Schuh"), words)).toBe(true); // 1 of 2 words is half
    expect(adMatchesWords(ad("Neue Schuhe im Sale"), words)).toBe(false);
    expect(adMatchesWords(ad("Abnehm-Einlagen"), words)).toBe(true);
  });

  it("reads the AI's shopper keywords", () => {
    expect(parseKeywords('1. "Magnetische Einlegesohlen"\n- Abnehm Einlagen\nEinlegesohlen Magnet\nextra one')).toEqual([
      "Magnetische Einlegesohlen", "Abnehm Einlagen", "Einlegesohlen Magnet",
    ]);
    expect(parseKeywords("a very long keyword phrase that goes on and on")).toEqual(["a very long keyword"]);
    expect(parseKeywords("")).toEqual([]);
  });

  it("finds a product's made-up name, not the store's", () => {
    expect(inventedName("VitaBoost PowerVest™ | Verhoog Energie", "Middo")).toBe("PowerVest");
    expect(inventedName("PestReject™ | Verjaag Insecten", "Dezizo")).toBe("PestReject");
    expect(inventedName("ReliveX™ Magnetische Inlegzolen", "ReliveX")).toBeUndefined(); // that's the store
    expect(inventedName("HandyBelt® - Gesploze Riem", "SupeRust")).toBe("HandyBelt");
    expect(inventedName("CloudPillo Kussen", "Cloudpillo")).toBeUndefined();
    expect(inventedName("Wijnkoeler – Geen Lauwe Wijn Meer")).toBeUndefined();
  });

  it("scores how much a store's ad pictures look like the product photo", () => {
    expect(pictureMatch([1, 0, 0], [[0, 1, 0], [0.8, 0.6, 0]])).toBe(80);
    expect(pictureMatch([1, 0], [])).toBe(0);
  });

  it("shows the stores selling the same product first", () => {
    const st = (host: string, ads: number, match?: number): FoundStore => ({ ...base, host, ads, copies: ads, ...(match !== undefined ? { match } : {}) });
    const stores = [st("dramabox.com", 9, 12), st("north-alpine.com", 2, 81), st("weckmethod.eu", 3, 64), st("nopic.se", 5)];
    expect(filterStores(stores, { sameProduct: true, sort: "match" }).map((s) => s.host)).toEqual(["north-alpine.com", "weckmethod.eu"]);
    expect(filterStores(stores, { sort: "match" }).map((s) => s.host)).toEqual(["north-alpine.com", "weckmethod.eu", "dramabox.com", "nopic.se"]);
  });
});
