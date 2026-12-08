// Screenshot to page: a screenshot of a landing or product page becomes one HTML file with Tailwind
// (screenPagesAi.ts asks Claude; screenPages.ts keeps the pages). The prompts and the checks on the answer. Pure.

export const MAX_NOTES = 1000;
export const MAX_HTML = 400_000;

/** Pages made or changed per day, by tier (lib/billing.ts byTier): each is one large AI answer. */
export const SCREEN_PAGE_RUNS = { admin: 200, paid: 30, trial: 5, free: 2 } as const;

export const SCREEN_PAGE_SYSTEM = `You are an expert front-end developer. You turn screenshots of web pages into one complete HTML file that looks exactly like the screenshot.

- Use Tailwind CSS from <script src="https://cdn.tailwindcss.com"></script>. Load fonts that look like the screenshot's from Google Fonts with a <link>.
- Match the screenshot closely: layout, spacing, colors (exact hex, e.g. bg-[#f4efe9]), font sizes and weights, borders, corners and shadows.
- Use the exact text from the screenshot. Write out every repeated item in full: never leave comments like "<!-- more items here -->".
- For photos, use https://placehold.co/WIDTHxHEIGHT/EEEEEE/999999?text=Short+description with the size they have in the screenshot. Draw icons and logos as inline SVG.
- Make it responsive: it must also look right on a phone.
- Make every menu item, button and icon that would open something (shop, buy, cart, search, account, logo) an <a href="#"> element: they are linked to the store later. Small plain JavaScript is fine for what the screenshot shows (menus, tabs, accordions, sliders); no other scripts or frameworks.
- Reply with only the HTML document, from <!DOCTYPE html> to </html>, without explanations.`;

/** Products the page shows instead of the screenshot's, at most this many. */
export const MAX_PAGE_PRODUCTS = 10;

export type PageProduct = { title: string; url: string; images: string[]; price?: { amount: number; currency: string } };

/** The products for the AI: what to show and where their buttons go. */
export function productsBrief(products: PageProduct[], fromScreenshot = true): string {
  if (!products.length) return "";
  const lines = products.slice(0, MAX_PAGE_PRODUCTS).map((p, i) =>
    [
      `${i + 1}. ${p.title}`,
      p.price ? `price ${p.price.amount.toFixed(2)} ${p.price.currency}` : "",
      p.images.length ? `photos: ${p.images.slice(0, 4).join(" ")}` : "",
      `link: ${p.url}`,
    ]
      .filter(Boolean)
      .join(" | "),
  );
  return [
    products.length > 1
      ? `Show these products${fromScreenshot ? " instead of the screenshot's" : ""}, in this order (the first is the main one where the page has one product):`
      : `The page sells this product${fromScreenshot ? " instead of the screenshot's" : ""}:`,
    ...lines,
    "Use their names and prices (written the way the page's language writes prices; leave a price out when none is given), their photos instead of " +
      "placeholders, and their link for every buy, shop and product button and for the product card." + (fromScreenshot ? " Keep the screenshot's layout and style." : ""),
  ].join("\n");
}

export function createPrompt(partsNote: string, notes?: string, products: PageProduct[] = []): string {
  return [
    "Build this page as one HTML file.",
    partsNote,
    productsBrief(products),
    notes?.trim() ? `The user's notes (follow them): ${notes.trim().slice(0, MAX_NOTES)}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

export function editPrompt(html: string, change: string, partsNote: string): string {
  return [
    partsNote ? "This is the page you built from the screenshot:" : "This is the page you built:",
    html,
    partsNote ? `(${partsNote})` : "",
    `Change it as the user asks and keep everything else the same: ${change.trim().slice(0, MAX_NOTES)}`,
    "Reply with the whole updated HTML document.",
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** The HTML document in the AI's answer (with or without a code fence), or null when there is none. */
export function extractHtml(answer: string): string | null {
  const text = answer.replace(/```(?:html)?/gi, "");
  const start = text.search(/<!DOCTYPE html|<html[\s>]/i);
  const end = text.toLowerCase().lastIndexOf("</html>");
  let html: string;
  if (start >= 0 && end > start) html = text.slice(start, end + "</html>".length);
  else if (start >= 0) html = `${text.slice(start).trim()}\n</body>\n</html>`; // cut off at the token limit: close it
  else if (/<body[\s>]/i.test(text)) html = `<!DOCTYPE html>\n<html>\n${text.trim()}\n</html>`;
  else return null;
  html = html.trim();
  return html.length >= 200 && html.length <= MAX_HTML ? html : null;
}

const decode = (s: string) =>
  s
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** A name for the page: its <title>, else its first heading. */
export function pageTitle(html: string): string {
  const title = decode(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "");
  const h1 = decode(html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1] ?? "");
  return (title || h1 || "Untitled page").slice(0, 80);
}


// Sales pages from a product link (Launch → "Sales page from a link"): no screenshot, the AI writes the whole page
// around the product, in one of the page types that sell for dropshippers.

export const PAGE_KINDS = ["listicle", "advertorial", "sales", "homepage"] as const;
export type PageKind = (typeof PAGE_KINDS)[number];
export const isPageKind = (k: unknown): k is PageKind => typeof k === "string" && (PAGE_KINDS as readonly string[]).includes(k);

export const PAGE_KIND_LABELS: Record<PageKind, { label: string; text: string }> = {
  listicle: { label: "Listicle", text: "“5 reasons why…”: numbered reasons with photos, built for cold traffic from ads." },
  advertorial: { label: "Advertorial", text: "Reads like an article: a story, the problem, the discovery, then the offer." },
  sales: { label: "Sales page", text: "A long product landing page: hero, benefits, how it works, reviews, FAQ and buy box." },
  homepage: { label: "Homepage", text: "A store front page around the product: hero, benefits, best sellers, story and newsletter." },
};

const KIND_BRIEF: Record<PageKind, string> = {
  listicle: [
    "Write a listicle pre-sell page: a headline like \"5 Reasons Why [audience] Are Switching To [product]\" (pick the number that fits, 5 to 7),",
    "a short intro, then each reason as a numbered block with a bold subheading, 2–4 short sentences and a photo, alternating sides on desktop.",
    "After the reasons: a short summary box with the product photo, the price, the offer from the user's notes if there is one, and a big buy button; the real reviews if the brief gives some; a small FAQ.",
    "Add a sticky buy button on phones. Clean editorial look: white background, dark text, one accent color for buttons.",
  ].join(" "),
  advertorial: [
    "Write an advertorial: a page laid out like an online magazine article (a small masthead with the store's or a neutral blog name, a category label and date),",
    "with a clear \"Advertisement\" label (in the page's language) at the very top, as EU law requires for paid content that reads like an article.",
    "Headline built on curiosity or a discovery, then a story told in short paragraphs: the everyday problem, why the usual fixes don't work, finding the product,",
    "how it works in plain words and what changed. Put photos between paragraphs and pull-quotes taken from the article's own text. Close with an offer box (photo, price, what's included, and a guarantee only if the user's notes give one) and a buy button,",
    "then the real reviews as reader comments if the brief gives some. Serif headline font, readable body text, narrow column like a news site.",
  ].join(" "),
  sales: [
    "Write a long product sales page: hero with the product photo, headline, sub-headline, price and buy button (a star rating line only from the real reviews' summary);",
    "a strip of 3–4 benefit icons; problem → solution; how it works in 3 steps; benefits with photos; a comparison table against the usual alternative;",
    "the real reviews if the brief gives some; guarantee and shipping; FAQ in an accordion; a final call to action. Add a sticky buy button on phones. Modern DTC brand look.",
  ].join(" "),
  homepage: [
    "Write a store homepage built around the product: an announcement bar, a menu bar (logo = the store's or product's name, links to shop, about, FAQ, contact),",
    "a hero with the product photo, headline and shop button, a benefits strip, the product (and any other products in the brief) as cards, how it works,",
    "the real reviews if the brief gives some, a short brand story, FAQ, a newsletter box and a footer. Modern DTC brand look.",
  ].join(" "),
};

export const WRITE_PAGE_SYSTEM = `You are a direct-response copywriter and front-end developer for e-commerce stores. You write pages that sell one product, as one complete HTML file.

- Use Tailwind CSS from <script src="https://cdn.tailwindcss.com"></script> and Google Fonts with a <link>.
- Write in the language of the product's own text unless the user's notes ask for another language.
- Sell with benefits the product really has. Never invent medical claims, certifications, awards, press mentions, experts, doctors, studies, statistics or exact sales numbers, and never a star rating or review count: proof sections only use facts the product or the user's notes give. When the brief gives real reviews, use only those, word for word, each with its source. Without them, leave reviews out, or write a few short ones only if the user's notes ask for them.
- Use the product's own photos where photos fit. For other images use https://placehold.co/WIDTHxHEIGHT/EEEEEE/999999?text=Short+description. Draw icons as inline SVG.
- Make it responsive: most visitors come from phone ads.
- Every buy, shop and product button goes to the product's link. Small plain JavaScript is fine (accordions, sticky bar, countdown); no other scripts or frameworks.
- Write out every item in full: never leave comments like "<!-- more items here -->".
- Reply with only the HTML document, from <!DOCTYPE html> to </html>, without explanations.`;

/** Real reviews the page may quote (lib/anyReviews.ts): word for word, each with where its buyer bought the product. */
export type QuotedReview = { name: string; rating: number; text: string; source: string };

export function reviewsBrief(reviews: QuotedReview[], summary?: { average: number; total: number; from: string }): string {
  if (!reviews.length) return "";
  return [
    "Use these real reviews for the reviews (and reader comments), word for word: don't change, shorten or add to them, and write no other reviews.",
    "Show each with its reviewer's name (or \"Verified buyer\" when empty) and its source as a small label, like \"Buyer on Amazon\".",
    summary ? `Their rating summary is ${summary.average} out of 5 from ${summary.total} reviews on ${summary.from}; say it that way, with the source.` : "",
    ...reviews.map((r, i) => `${i + 1}. ${r.rating}★ | ${r.name || "(no name)"} | source: ${r.source} | ${r.text}`),
  ]
    .filter(Boolean)
    .join("\n");
}

/** The brief for a page written around the products (the first is the one it sells). */
export function writePrompt(kind: PageKind, products: PageProduct[], notes?: string, reviews?: string, template?: string): string {
  return [
    `Make a ${PAGE_KIND_LABELS[kind].label.toLowerCase()}${kind === "homepage" ? "" : " page"}.`,
    template ?? KIND_BRIEF[kind],
    kind === "advertorial" && template ? "Put a clear \"Advertisement\" label (in the page's language) at the very top." : "",
    productsBrief(products, false),
    reviews ?? "",
    notes?.trim() ? `The user's notes (follow them): ${notes.trim().slice(0, MAX_NOTES)}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}
