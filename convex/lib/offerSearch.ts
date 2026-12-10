// Offer Search: find the stores advertising an offer ("Buy 2 get 1", "50% off", "Free shipping") in a
// country right now. The offer is searched in Meta's public Ad Library in the country's own language
// (convex/offerSearch.ts runs it through Apify), and the active ads that come back are grouped by the
// store they link to, with their offer chips (lib/offerTags.ts). Pure and unit tested.

import type { PictureMatch } from "./aliexpress";
import { offerTags, type OfferKind } from "./offerTags";
import { bigBrandIn } from "./productMatch";

export type OfferId = "bxgy" | "percent" | "free_shipping" | "free_gift" | "multibuy" | "half_price" | "flash" | "cod";
export type Lang = "en" | "da" | "sv" | "no" | "de" | "nl" | "fr" | "es" | "fi" | "it" | "pl" | "pt" | "ar";

/** The offers to pick from, and the words people use for them in each language (most common first). */
/** Each offer's words per language: `phrases` for the search (most common first), `more` for "Find more" (other ones). */
export const OFFERS: Record<OfferId, { label: string; phrases: Record<Lang, string[]>; more: Record<Lang, string[]> }> = {
  bxgy: {
    label: "Buy 2 get 1",
    phrases: {
      en: ["buy 1 get 1 free", "buy 2 get 1 free", "3 for 2"],
      da: ["1+1 gratis", "2+1 gratis", "køb 2 få 1 gratis"],
      sv: ["1+1 gratis", "2+1 gratis", "3 för 2"],
      no: ["1+1 gratis", "2+1 gratis", "3 for 2"],
      de: ["1+1 gratis", "2+1 gratis", "3 für 2"],
      nl: ["2+1 gratis", "1+1 gratis", "3 halen 2 betalen"],
      fr: ["1 acheté 1 offert", "2 achetés 1 offert", "1+1 offert"],
      es: ["2x1", "3x2", "compra 2 llévate 3"],
      fi: ["1+1 ilmaiseksi","2+1 ilmaiseksi","3 hinnalla 2"],
      it: ["1+1 gratis","2+1 gratis","3x2"],
      pl: ["1+1 gratis","2+1 gratis","3 w cenie 2"],
      pt: ["leve 2 pague 1","leve 3 pague 2","1+1 grátis"],
      ar: ["1+1 مجانا","2+1 مجانا","اشتري 2 واحصل على 1 مجانا"],
    },
    more: {
      en: ["2+1 free", "1+1 free", "bogo"],
      da: ["køb 1 få 1 gratis", "3 for 2", "kun i dag 1+1"],
      sv: ["köp 2 få 1 gratis", "köp 1 få 1 gratis", "endast idag 1+1"],
      no: ["kjøp 2 få 1 gratis", "kjøp 1 få 1 gratis", "kun i dag 1+1"],
      de: ["kaufe 2 erhalte 1 gratis", "nur heute 1+1", "3 zum Preis von 2"],
      nl: ["tijdelijk 1+1", "3 voor 2", "alleen vandaag 1+1"],
      fr: ["2+1 offert", "3 pour 2", "aujourd'hui seulement 1+1"],
      es: ["compra 1 llévate 2", "3 por 2", "solo hoy 2x1"],
      fi: ["osta 2 saat 1 ilmaiseksi","vain tänään 1+1","osta 1 saat 1 ilmaiseksi"],
      it: ["compra 2 ricevi 1 gratis","solo oggi 1+1","3 al prezzo di 2"],
      pl: ["kup 2 dostaniesz 1 gratis","tylko dziś 1+1","3 w cenie 2 promocja"],
      pt: ["compre 2 leve 3","só hoje 1+1","compre 1 leve 2"],
      ar: ["اشتري 1 واحصل على 1 مجانا","اليوم فقط 1+1","2 + 1 هدية"],
    },
  },
  percent: {
    label: "% off",
    phrases: {
      en: ["50% off", "40% off", "60% off"],
      da: ["50% rabat", "40% rabat", "60% rabat"],
      sv: ["50% rabatt", "40% rabatt", "60% rabatt"],
      no: ["50% rabatt", "40% rabatt", "60% rabatt"],
      de: ["50% Rabatt", "40% Rabatt", "60% Rabatt"],
      nl: ["50% korting", "40% korting", "60% korting"],
      fr: ["-50%", "50% de réduction", "-40%"],
      es: ["50% de descuento", "40% de descuento", "60% de descuento"],
      fi: ["50% alennus","40% alennus","60% alennus"],
      it: ["50% di sconto","40% di sconto","60% di sconto"],
      pl: ["50% rabatu","40% rabatu","60% rabatu"],
      pt: ["50% de desconto","40% de desconto","60% de desconto"],
      ar: ["خصم 50%","خصم 40%","خصم 60%"],
    },
    more: {
      en: ["70% off", "up to 50% off", "today only 50% off"],
      da: ["70% rabat", "op til 50% rabat", "kun i dag 50%"],
      sv: ["70% rabatt", "upp till 50% rabatt", "endast idag 50%"],
      no: ["70% rabatt", "opptil 50% rabatt", "kun i dag 50%"],
      de: ["70% Rabatt", "bis zu 50% Rabatt", "nur heute 50%"],
      nl: ["70% korting", "tot 50% korting", "alleen vandaag 50%"],
      fr: ["-70%", "jusqu'à -50%", "-60%"],
      es: ["70% de descuento", "hasta 50% de descuento", "solo hoy 50%"],
      fi: ["70% alennus","jopa 50% alennus","vain tänään 50%"],
      it: ["70% di sconto","fino al 50% di sconto","solo oggi 50%"],
      pl: ["70% rabatu","do 50% rabatu","tylko dziś 50%"],
      pt: ["70% de desconto","até 50% de desconto","só hoje 50%"],
      ar: ["خصم 70%","خصم يصل إلى 50%","اليوم فقط خصم 50%"],
    },
  },
  free_shipping: {
    label: "Free shipping",
    phrases: {
      en: ["free shipping", "free delivery"],
      da: ["gratis fragt", "gratis levering", "fri fragt"],
      sv: ["fri frakt", "gratis frakt"],
      no: ["gratis frakt", "fri frakt"],
      de: ["kostenloser Versand", "gratis Versand", "versandkostenfrei"],
      nl: ["gratis verzending", "gratis bezorging"],
      fr: ["livraison gratuite", "livraison offerte"],
      es: ["envío gratis", "envío gratuito"],
      fi: ["ilmainen toimitus","ilmainen postitus"],
      it: ["spedizione gratuita","spedizione gratis"],
      pl: ["darmowa dostawa","bezpłatna dostawa"],
      pt: ["envio grátis","portes grátis"],
      ar: ["شحن مجاني","توصيل مجاني"],
    },
    more: {
      en: ["free shipping today", "free shipping worldwide"],
      da: ["gratis fragt i dag", "fri levering"],
      sv: ["fri frakt idag", "fri leverans"],
      no: ["gratis frakt i dag", "fri levering"],
      de: ["gratis Lieferung", "kostenlose Lieferung"],
      nl: ["gratis verzending vandaag", "gratis levering"],
      fr: ["livraison gratuite aujourd'hui", "livraison offerte aujourd'hui"],
      es: ["envío gratis hoy", "envío gratuito hoy"],
      fi: ["ilmainen toimitus tänään","ilmainen kuljetus"],
      it: ["spedizione gratuita oggi","consegna gratuita"],
      pl: ["darmowa dostawa dziś","darmowa wysyłka"],
      pt: ["envio grátis hoje","entrega grátis"],
      ar: ["شحن مجاني اليوم","توصيل مجاني لجميع الطلبات"],
    },
  },
  free_gift: {
    label: "Free gift",
    phrases: {
      en: ["free gift"],
      da: ["gratis gave"],
      sv: ["gratis present"],
      no: ["gratis gave"],
      de: ["gratis Geschenk"],
      nl: ["gratis cadeau"],
      fr: ["cadeau offert"],
      es: ["regalo gratis"],
      fi: ["ilmainen lahja"],
      it: ["regalo gratis"],
      pl: ["darmowy prezent"],
      pt: ["oferta grátis"],
      ar: ["هدية مجانية"],
    },
    more: {
      en: ["free gift with every order", "gift included"],
      da: ["gratis gave med", "gave med i købet"],
      sv: ["gratis present med", "gåva på köpet"],
      no: ["gratis gave med", "gave på kjøpet"],
      de: ["Geschenk gratis", "gratis Geschenk dazu"],
      nl: ["gratis cadeau bij", "cadeau bij je bestelling"],
      fr: ["cadeau gratuit", "un cadeau offert"],
      es: ["regalo con tu pedido", "con regalo"],
      fi: ["lahja kaupan päälle","ilmainen lahja jokaisen tilauksen mukana"],
      it: ["regalo incluso","omaggio con ogni ordine"],
      pl: ["prezent gratis do zamówienia","gratis do każdego zamówienia"],
      pt: ["brinde grátis","oferta com a sua encomenda"],
      ar: ["هدية مع كل طلب","هدية مجانية مع الطلب"],
    },
  },
  multibuy: {
    label: "Buy more, save more",
    phrases: {
      en: ["buy more save more", "bundle and save"],
      da: ["køb flere spar mere"],
      sv: ["köp fler spara mer"],
      no: ["kjøp flere spar mer"],
      de: ["mehr kaufen mehr sparen"],
      nl: ["meer kopen meer besparen"],
      fr: ["achetez plus économisez plus"],
      es: ["compra más ahorra más"],
      fi: ["osta enemmän säästä enemmän"],
      it: ["più compri più risparmi"],
      pl: ["kup więcej oszczędzaj więcej"],
      pt: ["compre mais poupe mais"],
      ar: ["اشتري أكثر ووفر أكثر"],
    },
    more: {
      en: ["the more you buy the more you save", "bundle deal"],
      da: ["jo flere jo billigere", "pakketilbud"],
      sv: ["ju fler desto billigare", "paketpris"],
      no: ["jo flere jo billigere", "pakketilbud"],
      de: ["je mehr desto günstiger", "Bundle Angebot"],
      nl: ["hoe meer hoe voordeliger", "bundel korting"],
      fr: ["plus vous achetez plus vous économisez", "offre groupée"],
      es: ["cuantos más más ahorras", "pack ahorro"],
      fi: ["mitä enemmän ostat sitä enemmän säästät","pakettitarjous"],
      it: ["più ne prendi meno paghi","offerta bundle"],
      pl: ["im więcej kupisz tym taniej","zestaw promocyjny"],
      pt: ["quanto mais compra mais poupa","pack promocional"],
      ar: ["كلما اشتريت أكثر وفرت أكثر","عرض الباقة"],
    },
  },
  half_price: {
    label: "2nd item half price",
    phrases: {
      en: ["2nd item half price", "buy one get one half price"],
      da: ["2. stk halv pris", "køb 2 få halv pris"],
      sv: ["andra halva priset", "köp 2 halva priset"],
      no: ["2. halv pris", "kjøp 2 halv pris"],
      de: ["2. Artikel halber Preis", "zweites Teil halber Preis"],
      nl: ["2e halve prijs", "tweede halve prijs"],
      fr: ["2e à moitié prix", "le deuxième à moitié prix"],
      es: ["2ª unidad a mitad de precio", "segunda unidad al 50%"],
      fi: ["2. tuote puoleen hintaan", "toinen puoleen hintaan"],
      it: ["secondo a metà prezzo", "il secondo a metà prezzo"],
      pl: ["drugi produkt za pół ceny", "2. sztuka za pół ceny"],
      pt: ["2.ª unidade a metade do preço", "segunda unidade a metade do preço"],
      ar: ["القطعة الثانية بنصف السعر", "الثانية بنصف الثمن"],
    },
    more: {
      en: ["half price on the second", "50% off the second one"],
      da: ["halv pris på nr. 2", "2. vare til halv pris"],
      sv: ["halva priset på nummer 2", "andra varan halva priset"],
      no: ["halv pris på nr. 2", "andre til halv pris"],
      de: ["zweites Produkt zum halben Preis", "2. zum halben Preis"],
      nl: ["tweede voor de helft", "2e artikel halve prijs"],
      fr: ["2e article à -50%", "deuxième à -50%"],
      es: ["2ª unidad al 50%", "segunda unidad mitad de precio"],
      fi: ["toinen tuote -50%", "toinen puoleen hintaan tänään"],
      it: ["secondo al 50%", "secondo articolo a metà prezzo"],
      pl: ["druga sztuka -50%", "drugi produkt 50% taniej"],
      pt: ["segunda unidade -50%", "2.ª unidade com 50% de desconto"],
      ar: ["القطعة الثانية خصم 50%", "اشتري واحدة والثانية بنصف السعر"],
    },
  },
  flash: {
    label: "Flash sale",
    phrases: {
      en: ["flash sale", "last chance"],
      da: ["lynudsalg", "sidste chance"],
      sv: ["blixtrea", "sista chansen"],
      no: ["lynsalg", "siste sjanse"],
      de: ["Blitzangebot", "letzte Chance"],
      nl: ["flitsaanbieding", "laatste kans"],
      fr: ["vente flash", "dernière chance"],
      es: ["oferta flash", "última oportunidad"],
      fi: ["flash-ale", "viimeinen mahdollisuus"],
      it: ["offerta lampo", "ultima occasione"],
      pl: ["wyprzedaż błyskawiczna", "ostatnia szansa"],
      pt: ["venda relâmpago", "última oportunidade"],
      ar: ["تخفيضات سريعة", "الفرصة الأخيرة"],
    },
    more: {
      en: ["ends tonight", "sale ends today"],
      da: ["slutter i aften", "udsalget slutter i dag"],
      sv: ["slutar ikväll", "rean slutar idag"],
      no: ["slutter i kveld", "salget slutter i dag"],
      de: ["endet heute", "Sale endet heute"],
      nl: ["eindigt vanavond", "actie eindigt vandaag"],
      fr: ["se termine ce soir", "fin des soldes aujourd'hui"],
      es: ["termina esta noche", "la oferta termina hoy"],
      fi: ["päättyy tänään", "alennus päättyy tänään"],
      it: ["finisce stasera", "l'offerta termina oggi"],
      pl: ["kończy się dziś", "promocja kończy się dziś"],
      pt: ["termina hoje", "a promoção termina hoje"],
      ar: ["ينتهي الليلة", "ينتهي العرض اليوم"],
    },
  },
  cod: {
    label: "Cash on delivery",
    phrases: {
      en: ["cash on delivery", "pay on delivery"],
      da: ["betal ved levering", "efterkrav"],
      sv: ["betala vid leverans", "postförskott"],
      no: ["betal ved levering", "oppkrav"],
      de: ["Zahlung bei Lieferung", "Nachnahme"],
      nl: ["betalen bij levering", "rembours"],
      fr: ["paiement à la livraison", "payez à la livraison"],
      es: ["pago contra reembolso", "paga al recibir"],
      fi: ["maksu toimituksen yhteydessä", "postiennakko"],
      it: ["pagamento alla consegna", "contrassegno"],
      pl: ["płatność przy odbiorze", "za pobraniem"],
      pt: ["pagamento na entrega", "pague na entrega"],
      ar: ["الدفع عند الاستلام", "ادفع عند الاستلام"],
    },
    more: {
      en: ["COD available", "cash on delivery available"],
      da: ["kontant ved levering", "betal når du modtager"],
      sv: ["kontant vid leverans", "betala när du får varan"],
      no: ["kontant ved levering", "betal når du mottar"],
      de: ["Barzahlung bei Lieferung", "bezahle bei Erhalt"],
      nl: ["contant bij levering", "betaal bij ontvangst"],
      fr: ["règlement à la livraison", "payez à la réception"],
      es: ["contrareembolso disponible", "paga cuando lo recibas"],
      fi: ["maksa vastaanotettaessa", "maksu kotiovella"],
      it: ["paga alla consegna", "pagamento in contanti alla consegna"],
      pl: ["zapłać przy odbiorze", "płatność gotówką przy odbiorze"],
      pt: ["pague à entrega", "pagamento à cobrança"],
      ar: ["الدفع نقدا عند التسليم", "ادفع عند وصول الطلب"],
    },
  },
};
export const OFFER_IDS = Object.keys(OFFERS) as OfferId[];

/** "Find more": the offer's other phrases in the country's language. */
export function morePhrases(offer: OfferId, country: string): string[] {
  const lang = OFFER_COUNTRIES[country.toUpperCase()]?.lang ?? "en";
  return OFFERS[offer].more[lang].slice(0, 3);
}

/** Countries Offer Search covers, with the language their ads are written in. */
export const OFFER_COUNTRIES: Record<string, { name: string; lang: Lang }> = {
  DK: { name: "Denmark", lang: "da" },
  SE: { name: "Sweden", lang: "sv" },
  NO: { name: "Norway", lang: "no" },
  DE: { name: "Germany", lang: "de" },
  AT: { name: "Austria", lang: "de" },
  CH: { name: "Switzerland", lang: "de" },
  NL: { name: "Netherlands", lang: "nl" },
  BE: { name: "Belgium", lang: "nl" },
  FR: { name: "France", lang: "fr" },
  ES: { name: "Spain", lang: "es" },
  US: { name: "United States", lang: "en" },
  GB: { name: "United Kingdom", lang: "en" },
  IE: { name: "Ireland", lang: "en" },
  AU: { name: "Australia", lang: "en" },
  CA: { name: "Canada", lang: "en" },
  FI: { name: "Finland", lang: "fi" },
  IT: { name: "Italy", lang: "it" },
  PL: { name: "Poland", lang: "pl" },
  PT: { name: "Portugal", lang: "pt" },
  AE: { name: "United Arab Emirates", lang: "ar" },
  SA: { name: "Saudi Arabia", lang: "ar" },
};

const clean = (s: string) => s.replace(/\s+/g, " ").trim();

/** An error's message without Convex's "Uncaught Error:" prefix, request id or stack, for showing in Admin. */
export function shortError(message: string, max = 200): string {
  return message
    .replace(/\[CONVEX [^\]]*\]\s*/g, "")
    .replace(/\[Request ID: [^\]]*\]\s*/g, "")
    .replace(/^(Server Error\s*)?(Uncaught (Convex)?Error:\s*)?/, "")
    .replace(/\s+at\s+[\w.$<>]+\s*\([^)]*\)[\s\S]*$/, "")
    .replace(/\s+at\s+async[\s\S]*$/, "")
    .trim()
    .slice(0, max);
}

/**
 * What to type into the Ad Library: up to two of the offer's phrases in the country's language, each with
 * the user's extra words (a product or niche word in that language narrows it), or the user's own phrase.
 */
export function searchPhrases(input: { offer?: OfferId; country: string; extra?: string; custom?: string }): string[] {
  const extra = clean(input.extra ?? "").slice(0, 40);
  const custom = clean(input.custom ?? "").slice(0, 80);
  if (custom) return [clean(`${custom} ${extra}`)];
  const lang = OFFER_COUNTRIES[input.country.toUpperCase()]?.lang ?? "en";
  const offer = input.offer && OFFERS[input.offer] ? OFFERS[input.offer] : OFFERS.bxgy;
  return offer.phrases[lang].slice(0, 3).map((p) => clean(`${p} ${extra}`));
}

/** What the daily research and the Meta API import cover: the original offers and countries, so new options for manual searches don't change the daily spend. */
export const DAILY_OFFERS: OfferId[] = ["bxgy", "percent", "free_shipping", "free_gift", "multibuy"];
export const DAILY_COUNTRIES = ["DK", "SE", "NO", "DE", "AT", "CH", "NL", "BE", "FR", "ES", "US", "GB", "IE", "AU", "CA", "FI"];

/** The daily free import (metaAdLibrary.ts): each offer's most common phrase in the country's language. */
export function dailyOfferPhrases(country: string): { offer: OfferId; phrase: string }[] {
  const lang = OFFER_COUNTRIES[country.toUpperCase()]?.lang ?? "en";
  return DAILY_OFFERS.map((offer) => ({ offer, phrase: OFFERS[offer].phrases[lang][0] }));
}

/** The cache key: the same search within a few hours is answered from the last one, for everyone. */
export function searchKey(country: string, phrases: string[], dates?: AdDates): string {
  const when = dates?.from || dates?.to ? `|@${dates.from ?? ""}..${dates.to ?? ""}` : "";
  return `${country.toUpperCase()}|${phrases.map((p) => p.toLowerCase()).sort().join("|")}${when}`;
}

/** The days (YYYY-MM-DD) the searched ads started running between; either end can be open. */
export type AdDates = { from?: string; to?: string };

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const validDay = (d: unknown): d is string => typeof d === "string" && DAY.test(d) && !Number.isNaN(Date.parse(`${d}T00:00:00Z`)) && new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d;

/** The dates a search was asked for, cleaned: real days only, not in the future, from before to (swapped when the wrong way round). */
export function cleanDates(from: unknown, to: unknown, now = Date.now()): AdDates {
  const today = new Date(now).toISOString().slice(0, 10);
  let a = validDay(from) ? from : undefined;
  let b = validDay(to) ? to : undefined;
  if (a && a > today) a = today;
  if (b && b > today) b = today;
  if (a && b && a > b) [a, b] = [b, a];
  return { ...(a ? { from: a } : {}), ...(b ? { to: b } : {}) };
}

/** Whether an ad started in the dates (an ad with no start date stays: Meta didn't say). */
export function startedIn(ad: Pick<SearchAd, "startMs">, dates: AdDates | undefined): boolean {
  if (!dates || ad.startMs === undefined) return true;
  if (dates.from && ad.startMs < Date.parse(`${dates.from}T00:00:00Z`)) return false;
  if (dates.to && ad.startMs >= Date.parse(`${dates.to}T00:00:00Z`) + 86_400_000) return false;
  return true;
}

export function adLibrarySearchUrl(country: string, phrase: string, exact = true, dates?: AdDates): string {
  // Offers as exact phrases ("keyword_unordered" let "2+1 gratis" match every ad that merely says "gratis"); a product's
  // words loosely, since sellers name the same product in many ways.
  const p = new URLSearchParams({
    active_status: "active",
    ad_type: "all",
    country: country.toUpperCase(),
    q: exact ? `"${phrase}"` : phrase,
    search_type: exact ? "keyword_exact_phrase" : "keyword_unordered",
    media_type: "all",
    ...(dates?.from ? { "start_date[min]": dates.from } : {}),
    ...(dates?.to ? { "start_date[max]": dates.to } : {}),
  });
  return `https://www.facebook.com/ads/library/?${p.toString()}`;
}

const tokens = (t: string) => t.toLowerCase().normalize("NFC").split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** A product search's ads: those with at least half the words of one of the keywords ("Einlegesohlen" for "Magnetische Einlegesohlen"). */
export function adMatchesWords(ad: Pick<SearchAd, "headline" | "body">, keywords: string[]): boolean {
  const have = new Set(tokens(`${ad.headline}\n${ad.body}`));
  return keywords.some((k) => {
    const want = tokens(k);
    return want.length > 0 && want.filter((w) => have.has(w)).length >= Math.ceil(want.length / 2);
  });
}

/** The AI's shopper keywords: up to 3 lines, numbering, bullets and quotes stripped, 4 words each at most. */
export function parseKeywords(text: string): string[] {
  return text
    .split("\n")
    .map((l) => l.replace(/^\s*(?:\d+[.)]|[-*•])\s*/, "").replace(/["'“”„]/g, "").trim().split(/\s+/).slice(0, 4).join(" "))
    .filter(Boolean)
    .slice(0, 3);
}

const sameWord = (a: string, b?: string) => !!b && a.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "") === b.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** A product's made-up name ("PowerVest™", "HandyBelt®", "PestReject"), which dropshippers often keep in every country;
 * not the store's own name. Marked with ™/® first, else a CamelCase word. */
export function inventedName(title: string, brand?: string): string | undefined {
  const marked = [...title.matchAll(/([\p{L}\p{N}]+)\s*[™®]/gu)].map((m) => m[1]);
  const camel = title.split(/[^\p{L}\p{N}]+/u).filter((w) => /\p{Ll}\p{Lu}/u.test(w));
  return [...marked, ...camel].find((w) => w.length >= 4 && !sameWord(w, brand));
}

/** How much a store's ad pictures look like the product photo: the best cosine similarity, 0-100. */
export function pictureMatch(product: number[], samples: number[][]): number {
  const norm = (v: number[]) => Math.sqrt(v.reduce((n, x) => n + x * x, 0)) || 1;
  const p = norm(product);
  const best = Math.max(0, ...samples.map((s) => s.reduce((n, x, i) => n + x * (product[i] ?? 0), 0) / (p * norm(s))));
  return Math.round(best * 100);
}

/** From this picture match a store counts as selling the same product (ad pictures vs a plain product photo). */
export const SAME_PRODUCT_MATCH = 60;

/** The daily offer research (Admin → Offer research): every offer's main phrase, one run per country. */
export function researchUrls(country: string): string[] {
  return dailyOfferPhrases(country).map((p) => adLibrarySearchUrl(country, p.phrase));
}

/** Ads per country for a day's research: the total shared out, at least the scraper's minimum of 10. */
export function researchAdsPerCountry(total: number, countries: number): number {
  if (!(countries > 0)) return 0;
  return Math.max(10, Math.ceil(Math.max(0, total) / countries));
}

/** One ad from the Ad Library, the parts Offer Search needs. */
export type SearchAd = {
  id: string;
  pageId?: string;
  pageName: string;
  link: string;
  headline: string;
  body: string;
  image?: string;
  startMs?: number;
  copies: number;
  /** EU/UK reach from the ad's details (Meta's DSA data); EU and UK searches only. */
  reach?: number;
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;
const get = (o: Json, ...keys: string[]): Json => {
  for (const k of keys) {
    let cur = o;
    for (const part of k.split(".")) cur = cur == null ? undefined : cur[part];
    if (cur !== undefined && cur !== null && cur !== "" && !(Array.isArray(cur) && cur.length === 0)) return cur;
  }
  return undefined;
};
const isTemplate = (s: unknown) => typeof s === "string" && /\{\{[^}]+\}\}/.test(s);

/** Strips Facebook's l.facebook.com redirect and fbclid from an ad's link. */
export function adLink(u: unknown): string {
  if (typeof u !== "string" || !u) return "";
  try {
    const url = new URL(u);
    if (/(^|\.)lm?\.facebook\.com$/.test(url.hostname) && url.searchParams.get("u")) return adLink(url.searchParams.get("u"));
    url.searchParams.delete("fbclid");
    return url.toString();
  } catch {
    return "";
  }
}

/** A row of the Apify Ad Library scraper's dataset as a SearchAd; null for error rows and ads without an id. */
export function toSearchAd(it: Json): SearchAd | null {
  const id = get(it, "ad_archive_id", "adArchiveID", "adArchiveId", "adId");
  if (!id) return null;
  const s = get(it, "snapshot") ?? {};
  const cards: Json[] = get(s, "cards") ?? [];
  let body: string = get(s, "body.text", "body.markup.__html") ?? (typeof s.body === "string" ? s.body : "") ?? "";
  if ((!body || isTemplate(body)) && cards[0]?.body) body = cards[0].body;
  if (isTemplate(body)) body = "";
  const pageName = String(get(it, "page_name", "pageName") ?? get(s, "page_name", "pageName") ?? "");
  const titles = [get(s, "title"), cards[0]?.title, get(s, "link_description")].filter((t) => typeof t === "string" && t.trim() && !isTemplate(t));
  const start = get(it, "start_date", "startDate");
  const startNum = typeof start === "number" ? start : /^\d+$/.test(String(start ?? "")) ? Number(start) : Date.parse(String(start ?? ""));
  return {
    id: String(id),
    ...(get(it, "page_id", "pageID", "pageId") ? { pageId: String(get(it, "page_id", "pageID", "pageId")) } : {}),
    pageName: pageName || "Unknown advertiser",
    link: adLink(get(s, "link_url", "linkUrl") ?? cards.find((c) => c?.link_url || c?.linkUrl)?.link_url ?? cards.find((c) => c?.linkUrl)?.linkUrl),
    headline: String(titles[0] ?? "").slice(0, 300),
    body: String(body ?? "").slice(0, 1500),
    ...(() => {
      const image =
        get(s, "images.0.original_image_url", "images.0.originalImageUrl", "images.0.resized_image_url", "images.0.resizedImageUrl") ??
        get(s, "videos.0.video_preview_image_url", "videos.0.videoPreviewImageUrl") ??
        get(s, "cards.0.original_image_url", "cards.0.originalImageUrl", "cards.0.video_preview_image_url", "cards.0.videoPreviewImageUrl");
      return image ? { image: String(image) } : {};
    })(),
    ...(Number.isFinite(startNum) && startNum > 0 ? { startMs: startNum < 1e12 ? startNum * 1000 : startNum } : {}),
    copies: Math.max(1, Number(get(it, "collation_count", "collationCount") ?? 1) || 1),
    ...(() => {
      const reach = Number(get(it, "aaa_info.eu_total_reach", "transparency_by_location.eu_transparency.eu_total_reach", "transparency_by_location.uk_transparency.total_reach", "eu_total_reach") ?? 0);
      return reach > 0 ? { reach } : {};
    })(),
  };
}

/** Hosts an ad can link to that aren't the advertiser's store: social and link pages, app stores, marketplaces, big retailers,
 * and software, travel and media advertisers that are never a dropshipper (they showed up among real results as noise). */
const NOT_A_STORE = /(^|\.)(facebook\.com|fb\.me|fb\.com|instagram\.com|messenger\.com|wa\.me|whatsapp\.com|youtube\.com|youtu\.be|tiktok\.com|linktr\.ee|bit\.ly|google\.com|apple\.com|play\.google\.com|t\.me|telegram\.org|snapchat\.com|pinterest\.com|linkedin\.com|twitter\.com|x\.com|beacons\.ai|taplink\.cc|lnk\.bio|carrd\.co|solo\.to|typeform\.com|forms\.gle|calendly\.com|shopify\.com|wix\.com|squarespace\.com|canva\.com|hubspot\.com|spotify\.com|netflix\.com|booking\.com|airbnb\.com|uber\.com|tripadvisor\.com|amazon\.[a-z.]{2,6}|ebay\.[a-z.]{2,6}|aliexpress\.[a-z.]{2,6}|alibaba\.com|temu\.com|shein\.[a-z.]{2,6}|etsy\.com|walmart\.com|wish\.com|zalando\.[a-z.]{2,6}|ikea\.com|wayfair\.[a-z.]{2,6})$/i;

export function storeHost(link: string): string | null {
  try {
    const host = new URL(link).hostname.toLowerCase().replace(/^www\./, "");
    return host && !NOT_A_STORE.test(host) ? host : null;
  } catch {
    return null;
  }
}

/** A product a store's ads link to, read from the Shopify store's /products/<handle>.json. */
export type FoundProduct = {
  handle: string;
  url: string;
  title: string;
  /** In the store's currency (FoundStore.currency). */
  price?: number;
  compareAt?: number;
  image?: string;
  /** The cheapest AliExpress picture match: its price in USD and how many times the store's price it is. */
  sourcing?: { price: number; url: string; title: string; markup: number };
};

export type FoundStore = {
  host: string;
  advertisers: string[];
  pageId?: string;
  /** Ads in this search (Meta's copies of an ad count once). */
  ads: number;
  /** Ad copies Meta grouped under these ads. */
  copies: number;
  /** Days the oldest of these ads has run. */
  oldestDays: number;
  /** The offers the ads promise, most common first. */
  offers: { label: string; count: number }[];
  productPaths: string[];
  sample: { id: string; headline: string; image?: string; days: number; offers: string[] }[];
  shopify?: boolean;
  /** EU/UK reach of these ads together (spend = reach ÷ 1,000 × CPM); missing outside the EU and UK. */
  reach?: number;
  /** From the store's /meta.json (Shopify): its currency and the country it's registered in. */
  currency?: string;
  storeCountry?: string;
  /** The products its ads link to, most linked first. */
  products?: FoundProduct[];
  /** Set where several countries' results are shown together (Admin → Offer research). */
  country?: string;
  /** Products in the store's catalogue (Shopify /products.json, counted up to 250); searches before store types. */
  productCount?: number;
  /** The store's published products (/meta.json), its product types, the share on sale and with ™ in the title. */
  catalogue?: number;
  productTypes?: number;
  onSaleShare?: number;
  tmShare?: number;
  /** A vendor left at Shopify's default name ("Mijn winkel", "My Store"): a store set up in a hurry. */
  defaultVendor?: boolean;
  /** Dropshipping apps seen on its home page (reviews imported from AliExpress, parcel tracking, sourcing apps). */
  apps?: string[];
  /** Ads that started in the last FRESH_DAYS days: a store adding ads is scaling; searches from before this don't have it. */
  freshAds?: number;
  /** The ads counted for it (ids), so "Find more" doesn't count one twice. */
  adIds?: string[];
  /** A product search (Who else sells this): how much its ad pictures look like the product photo, 0-100. */
  match?: number;
  /** How likely the store is a dropshipper (dropshipScore). */
  dropship?: Dropship;
};

export type StoreType = "hero" | "niche" | "general" | "brand";
/** `type` is missing on searches from before store types. */
export type Dropship = { score: number; likely: boolean; type?: StoreType; reasons: string[] };

// The offer kinds (lib/offerTags.ts) that count as each searched offer; "3 for 2" is the same deal as "2+1".
const OFFER_KINDS: Record<OfferId, OfferKind[]> = {
  bxgy: ["bxgy", "xfory"],
  percent: ["percent"],
  free_shipping: ["free_shipping"],
  free_gift: ["free_gift"],
  multibuy: ["xfory", "bxgy", "percent"],
  half_price: [],
  flash: ["urgency"],
  cod: [],
};
const words = (t: string) => ` ${t.toLowerCase().normalize("NFC").replace(/[^\p{L}\p{N}%+]+/gu, " ").trim()} `;

/** Whether an ad shows the offer searched for: its offer tags, or the searched words themselves. */
export function adShowsOffer(ad: Pick<SearchAd, "headline" | "body">, offer: OfferId | null, phrases: string[]): boolean {
  const text = `${ad.headline}
${ad.body}`;
  const kinds = offer ? OFFER_KINDS[offer] : [];
  if (kinds.length && offerTags(text).some((t) => kinds.includes(t.kind))) return true;
  const have = words(text);
  return phrases.some((p) => {
    const want = words(p);
    return want.trim() !== "" && have.includes(want);
  });
}

const URGENCY = new Set(["Ends today", "Ends soon", "Limited time"]);
const BIG_DISCOUNT = 0.3;
const ON_SALE = 0.6;
const TM_TITLES = 0.15;
// Catalogue limits: a hero store sells a handful of products, a niche store a few dozen of a few kinds.
const HERO = { products: 15, types: 3 };
const NICHE = { products: 80, types: 8 };

/** Apps (lib/storeInspect.ts names) that dropshippers use: reviews imported from AliExpress, tracking for slow parcels. */
export const DROPSHIP_APPS = new Set(["Loox", "Ali Reviews", "Parcel Panel", "Track123", "Trackpanda"]);
const SOURCING: [RegExp, string][] = [
  [/dsers/i, "DSers"],
  [/autods/i, "AutoDS"],
  [/cjdropshipping|cj-dropshipping/i, "CJ Dropshipping"],
  [/zendrop/i, "Zendrop"],
  [/sellthetrend|sell-the-trend/i, "Sell The Trend"],
  [/spocket/i, "Spocket"],
];
/** Apps that order from suppliers for the store. */
export const SOURCING_APPS = new Set(SOURCING.map(([, name]) => name));

/** The supplier-ordering apps a store's page code mentions. */
export function sourcingAppsIn(html: string): string[] {
  return SOURCING.filter(([re]) => re.test(html)).map(([, name]) => name);
}

const DEFAULT_VENDORS = new Set(["mijn winkel", "my store", "mein shop", "ma boutique", "mi tienda", "min butik", "min butikk"]);
export const isDefaultVendor = (vendor: string) => DEFAULT_VENDORS.has(vendor.trim().toLowerCase());

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/**
 * What kind of store this is, from what could be read: a hero store (a handful of products), a niche dropship store
 * (a few dozen of a few kinds), a general store, or a brand/retailer. Big brands and non-Shopify stores are brands.
 * Evidence points: most products on sale, dropship apps (sourcing apps count double), ™ titles, a default vendor,
 * urgency in its ads, a big discount on its main product, an AliExpress match.
 */
export function storeType(s: FoundStore): Dropship {
  if (bigBrandIn(`${s.host} ${s.advertisers.join(" ")}`)) return { score: 0, likely: false, type: "brand", reasons: ["Big brand"] };
  if (!s.shopify) return { score: 0, likely: false, type: "brand", reasons: [] };
  let score = 0;
  const reasons: string[] = [];
  const size = s.catalogue ?? s.productCount;
  if (size !== undefined && size > 0) reasons.push(plural(size, "product"));
  if (s.productTypes) reasons.push(plural(s.productTypes, "type"));
  if ((s.onSaleShare ?? 0) >= ON_SALE) {
    score += 1;
    reasons.push(`${Math.round((s.onSaleShare ?? 0) * 100)}% on sale`);
  }
  const apps = (s.apps ?? []).filter((a) => DROPSHIP_APPS.has(a) || SOURCING_APPS.has(a));
  if (apps.some((a) => DROPSHIP_APPS.has(a))) score += 1;
  if (apps.some((a) => SOURCING_APPS.has(a))) score += 2;
  if (apps.length) reasons.push(apps.join(", "));
  if ((s.tmShare ?? 0) >= TM_TITLES) {
    score += 1;
    reasons.push("™ titles");
  }
  if (s.defaultVendor) {
    score += 1;
    reasons.push("default vendor");
  }
  if (s.offers.some((o) => URGENCY.has(o.label))) {
    score += 1;
    reasons.push("Urgency ads");
  }
  const off = Math.max(0, ...(s.products ?? []).map((p) => (p.compareAt && p.price !== undefined && p.compareAt > p.price ? (p.compareAt - p.price) / p.compareAt : 0)));
  if (off >= BIG_DISCOUNT) {
    score += 1;
    reasons.push(`−${Math.round(off * 100)}%`);
  }
  const match = (s.products ?? []).find((p) => p.sourcing)?.sourcing;
  if (match) {
    score += 1;
    reasons.push(`On AliExpress ×${match.markup}`);
  }
  const types = s.productTypes ?? 0;
  const type: StoreType =
    size !== undefined && size <= HERO.products && types <= HERO.types && score >= 1
      ? "hero"
      : size !== undefined && size <= NICHE.products && types <= NICHE.types && score >= 2
        ? "niche"
        : score >= 3
          ? "general"
          : "brand";
  return { score, likely: type !== "brand", type, reasons };
}

/** A product title as words to search Meta for: before "|", " - ", " – ", ":" or "(", without ™/® and the store's brand. */
export function shortProductName(title: string, brand?: string): string {
  let t = title.replace(/[™®]/g, " ").split(/\s[|\-–:]\s|\(|\|/)[0];
  if (brand) t = t.replace(new RegExp(`\\b${brand.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "gi"), " ");
  return t.replace(/[,.!]+/g, " ").split(/\s+/).filter(Boolean).slice(0, 4).join(" ");
}

const MAX_AD_IDS = 200;

/** Offer Search's automatic AliExpress matches a day, for all users (OFFER_PICTURES_PER_DAY, default 100). */
export const offerPictureLimit = () => Math.max(0, Number(process.env.OFFER_PICTURES_PER_DAY ?? 100) || 0);

/** The supplier listing to compare against: the one most people buy, else the middle price of the 3 cheapest
 * (the cheapest alone is often a near-miss). */
export function bestSupplierMatch(matches: PictureMatch[]): PictureMatch | undefined {
  const bought = matches.filter((m) => m.orders);
  if (bought.length) return bought.reduce((a, b) => ((b.orders ?? 0) > (a.orders ?? 0) ? b : a));
  const cheapest = [...matches].sort((a, b) => a.price - b.price).slice(0, 3);
  return cheapest[Math.floor((cheapest.length - 1) / 2)];
}

const LANGUAGE_NAMES: Record<Lang, string> = { en: "English", da: "Danish", sv: "Swedish", no: "Norwegian", de: "German", nl: "Dutch", fr: "French", es: "Spanish", fi: "Finnish", it: "Italian", pl: "Polish", pt: "Portuguese", ar: "Arabic" };
/** The language a country's Offer Search uses, by name ("German"), or undefined for a country we don't search. */
export function searchLanguage(country: string): string | undefined {
  const c = OFFER_COUNTRIES[country.toUpperCase()];
  return c ? LANGUAGE_NAMES[c.lang] : undefined;
}

/** A "Find more" run's stores added to the first run's: counts added up for stores found twice, new ones after. */
export function mergeStores(first: FoundStore[], more: FoundStore[], max = 80): FoundStore[] {
  const out = first.map((s) => ({ ...s, offers: [...s.offers.map((o) => ({ ...o }))] }));
  const byHost = new Map(out.map((s) => [s.host, s]));
  for (const m of more) {
    const s = byHost.get(m.host);
    if (!s) {
      out.push(m);
      byHost.set(m.host, m);
      continue;
    }
    s.ads += m.ads;
    s.copies += m.copies;
    if (m.adIds) s.adIds = [...(s.adIds ?? []), ...m.adIds].slice(0, MAX_AD_IDS);
    s.oldestDays = Math.max(s.oldestDays, m.oldestDays);
    if (m.reach) s.reach = (s.reach ?? 0) + m.reach;
    if (m.freshAds) s.freshAds = (s.freshAds ?? 0) + m.freshAds;
    for (const o of m.offers) {
      const have = s.offers.find((x) => x.label === o.label);
      if (have) have.count += o.count;
      else s.offers.push({ ...o });
    }
    s.offers.sort((a, b) => b.count - a.count);
  }
  return out.slice(0, max);
}

/** "/collections/x/products/seat-cover/" → "seat-cover"; null for links that aren't to a product. */
export function productHandle(path: string): string | null {
  const m = /\/products\/([^/?#]+)/.exec(path);
  return m ? decodeURIComponent(m[1]).toLowerCase() : null;
}

/** A Shopify store's /meta.json: null when it isn't one (the Shopify check). `products` is its published count. */
export function readShopMeta(json: unknown): { currency?: string; country?: string; products?: number } | null {
  const m = (json ?? {}) as { myshopify_domain?: unknown; currency?: unknown; country?: unknown; published_products_count?: unknown };
  if (typeof m.myshopify_domain !== "string" || !m.myshopify_domain) return null;
  const count = m.published_products_count;
  return {
    ...(typeof m.currency === "string" && /^[A-Z]{3}$/.test(m.currency) ? { currency: m.currency } : {}),
    ...(typeof m.country === "string" && /^[A-Z]{2}$/.test(m.country) ? { country: m.country } : {}),
    ...(typeof count === "number" && Number.isFinite(count) && count >= 0 ? { products: count } : {}),
  };
}

const share = (n: number, of: number) => Math.round((n / of) * 100) / 100;

/** What a store's /products.json says about it: product types, the share on sale (first variant), ™ titles, a default vendor. */
export function catalogueSignals(products: unknown): Pick<FoundStore, "productTypes" | "onSaleShare" | "tmShare" | "defaultVendor"> {
  if (!Array.isArray(products) || !products.length) return {};
  const list = products as { product_type?: unknown; title?: unknown; vendor?: unknown; variants?: { price?: unknown; compare_at_price?: unknown }[] }[];
  const types = new Set(list.map((p) => (typeof p.product_type === "string" ? p.product_type.trim().toLowerCase() : "")).filter(Boolean));
  const onSale = list.filter((p) => {
    const v = Array.isArray(p.variants) ? p.variants[0] : undefined;
    const price = Number(v?.price);
    return price > 0 && Number(v?.compare_at_price) > price;
  }).length;
  const tm = list.filter((p) => typeof p.title === "string" && /[™®]/.test(p.title)).length;
  return {
    productTypes: types.size,
    onSaleShare: share(onSale, list.length),
    tmShare: share(tm, list.length),
    ...(list.some((p) => typeof p.vendor === "string" && isDefaultVendor(p.vendor)) ? { defaultVendor: true } : {}),
  };
}

/** A Shopify /products/<handle>.json as a FoundProduct (first variant's price); null when it isn't a product. */
export function readShopifyProduct(json: unknown, host: string, handle: string): FoundProduct | null {
  const p = ((json ?? {}) as { product?: Json }).product;
  if (!p || typeof p.title !== "string" || !p.title.trim()) return null;
  const v = Array.isArray(p.variants) ? p.variants[0] : undefined;
  const price = Number(v?.price);
  const compareAt = Number(v?.compare_at_price);
  const src = p.image?.src ?? (Array.isArray(p.images) ? p.images[0]?.src : undefined);
  const image = typeof src === "string" ? (src.startsWith("//") ? `https:${src}` : src) : "";
  return {
    handle,
    url: `https://${host}/products/${encodeURIComponent(handle)}`,
    title: p.title.trim().slice(0, 200),
    ...(price > 0 ? { price } : {}),
    ...(compareAt > price && price > 0 ? { compareAt } : {}),
    ...(/^https:\/\//.test(image) ? { image } : {}),
  };
}

/** An ad this young counts as new. */
export const FRESH_DAYS = 14;
const NEW_STORE_DAYS = 21;
const STALE_DAYS = 180;
export const SCALING_FROM = 25;

/**
 * How fast a store looks to be scaling, from what the search saw: new ads (started in the last two weeks), clones of its ads
 * (Meta's duplicate copies, which a winner gets), EU reach (log scale) and how many ads it runs. A store whose ads are all
 * older than six months loses points. About 0-58; SCALING_FROM or more counts as scaling.
 */
export function scalingScore(s: Pick<FoundStore, "ads" | "copies" | "reach" | "oldestDays" | "freshAds">): number {
  const fresh = Math.min(s.freshAds ?? 0, 10) * 2;
  const clones = Math.min(Math.max(0, s.copies - s.ads), 10);
  const reach = s.reach && s.reach > 0 ? Math.min(Math.floor(Math.log10(s.reach)) * 3, 18) : 0;
  const ads = Math.min(s.ads, 10);
  const stale = s.oldestDays > STALE_DAYS && !s.freshAds ? 10 : 0;
  return Math.max(0, fresh + clones + reach + ads - stale);
}

/** Flags for a store card: New (its oldest ad is under three weeks old, with 2+ ads), Scaling, Stale (old ads only, none new). */
export function storeTrend(s: Pick<FoundStore, "ads" | "copies" | "reach" | "oldestDays" | "freshAds">): { isNew: boolean; scaling: boolean; stale: boolean } {
  return {
    isNew: s.oldestDays > 0 && s.oldestDays <= NEW_STORE_DAYS && s.ads >= 2,
    scaling: scalingScore(s) >= SCALING_FROM,
    stale: s.oldestDays > STALE_DAYS && !s.freshAds,
  };
}

export type StoreSort = "ads" | "days" | "reach" | "dropship" | "match" | "scaling";
export type StoreFilter = { shopifyOnly?: boolean; likelyOnly?: boolean; sameProduct?: boolean; type?: StoreType; minAds?: number; minDays?: number; minReach?: number; country?: string; sort?: StoreSort };

// Likely dropshippers first: hero, niche, general (and likely ones from before store types), then the rest.
const TYPE_ORDER: Record<StoreType, number> = { hero: 0, niche: 1, general: 2, brand: 4 };
const typeRank = (s: FoundStore) => (s.dropship?.type ? TYPE_ORDER[s.dropship.type] : s.dropship?.likely ? 3 : 4);

/** The page's filters and sorting over a search's stores (Offer Search and Admin → Offer research). */
export function filterStores(stores: FoundStore[], f: StoreFilter): FoundStore[] {
  const out = stores.filter(
    (s) => (!f.shopifyOnly || s.shopify) && (!f.likelyOnly || s.dropship?.likely) && (!f.type || s.dropship?.type === f.type) && (!f.sameProduct || (s.match ?? 0) >= SAME_PRODUCT_MATCH) && s.ads >= (f.minAds ?? 0) && s.oldestDays >= (f.minDays ?? 0) && (s.reach ?? 0) >= (f.minReach ?? 0) && (!f.country || s.country === f.country),
  );
  if (f.sort === "match") return out.sort((a, b) => (b.match ?? -1) - (a.match ?? -1) || b.ads - a.ads);
  if (f.sort === "scaling") return out.sort((a, b) => scalingScore(b) - scalingScore(a) || (b.reach ?? 0) - (a.reach ?? 0) || b.ads - a.ads);
  if (f.sort === "dropship") return out.sort((a, b) => typeRank(a) - typeRank(b) || scalingScore(b) - scalingScore(a) || (b.reach ?? 0) - (a.reach ?? 0) || b.ads - a.ads);
  if (f.sort === "days") return out.sort((a, b) => b.oldestDays - a.oldestDays || b.ads - a.ads);
  if (f.sort === "reach") return out.sort((a, b) => (b.reach ?? 0) - (a.reach ?? 0) || b.ads - a.ads);
  return out.sort((a, b) => b.ads - a.ads || b.copies - a.copies || b.oldestDays - a.oldestDays);
}

/**
 * The made-up product names (see inventedName) of the best likely dropshippers' main products, up to `max`, one per store:
 * dropshippers keep a product's name in every country and for every seller, so searching them finds more sellers of
 * the same winners. Stores in the page's default order (type, then scaling).
 */
export function topProductNames(stores: FoundStore[], max = 3): string[] {
  const out: string[] = [];
  for (const s of filterStores(stores, { likelyOnly: true, sort: "dropship" })) {
    const title = s.products?.[0]?.title;
    const name = title ? inventedName(title, s.advertisers[0]) : undefined;
    if (name && name.length <= 40 && !out.some((n) => n.toLowerCase() === name.toLowerCase())) out.push(name);
    if (out.length >= max) break;
  }
  return out;
}

/** The ads grouped by the store they link to, busiest first: most ads, then longest running. */
export function groupByStore(ads: SearchAd[], now = Date.now()): FoundStore[] {
  const groups = new Map<string, { ads: SearchAd[] }>();
  const seen = new Set<string>();
  for (const ad of ads) {
    if (seen.has(ad.id)) continue;
    seen.add(ad.id);
    const host = storeHost(ad.link);
    if (!host) continue;
    const g = groups.get(host) ?? { ads: [] };
    g.ads.push(ad);
    groups.set(host, g);
  }
  const days = (ad: SearchAd) => (ad.startMs ? Math.max(0, Math.floor((now - ad.startMs) / 86_400_000)) : 0);
  const stores: FoundStore[] = [...groups.entries()].map(([host, g]) => {
    const offerCount = new Map<string, number>();
    const sample = g.ads
      .map((ad) => ({ ad, days: days(ad), offers: [...new Set(offerTags(`${ad.headline}\n${ad.body}`).map((t) => t.label))] }))
      .sort((a, b) => b.days - a.days);
    for (const x of sample) for (const o of x.offers) offerCount.set(o, (offerCount.get(o) ?? 0) + 1);
    // Product links, most linked first, as /products/<handle> whatever collection they went through.
    const paths = new Map<string, number>();
    for (const ad of g.ads) {
      try {
        const handle = productHandle(new URL(ad.link).pathname);
        if (handle) paths.set(`/products/${handle}`, (paths.get(`/products/${handle}`) ?? 0) + 1);
      } catch {
        // not a URL
      }
    }
    const reach = g.ads.reduce((n, a) => n + (a.reach ?? 0), 0);
    const freshAds = g.ads.filter((a) => a.startMs && days(a) <= FRESH_DAYS).length;
    return {
      host,
      advertisers: [...new Set(g.ads.map((a) => a.pageName))].slice(0, 3),
      ...(g.ads.find((a) => a.pageId)?.pageId ? { pageId: g.ads.find((a) => a.pageId)!.pageId } : {}),
      ads: g.ads.length,
      adIds: g.ads.map((a) => a.id).slice(0, MAX_AD_IDS),
      copies: g.ads.reduce((n, a) => n + a.copies, 0),
      oldestDays: sample[0]?.days ?? 0,
      offers: [...offerCount.entries()].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count).slice(0, 5),
      productPaths: [...paths.entries()].sort((a, b) => b[1] - a[1]).map(([p]) => p).slice(0, 5),
      ...(reach > 0 ? { reach } : {}),
      ...(freshAds > 0 ? { freshAds } : {}),
      sample: sample.slice(0, 3).map((x) => ({ id: x.ad.id, headline: x.ad.headline || x.ad.body.split("\n")[0].slice(0, 120), ...(x.ad.image ? { image: x.ad.image } : {}), days: x.days, offers: x.offers.slice(0, 3) })),
    };
  });
  return stores.sort((a, b) => b.ads - a.ads || b.copies - a.copies || b.oldestDays - a.oldestDays);
}
