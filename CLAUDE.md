# AdSpy Pro

Ad and product research app: React + Vite frontend (`src/`), Convex backend (`convex/`), deployed on Vercel.
Vercel runs `convex deploy` on every push to `main`, so merging a PR ships both frontend and backend.

## Commands

- `pnpm test` runs all tests (vitest: `convex/**/*.test.ts` in edge-runtime, `src/**/*.test.tsx` in jsdom)
- `npx tsc --noEmit -p convex` typechecks the backend (`pnpm build` only checks the frontend)
- `pnpm build` typechecks the frontend and builds
- `npx eslint <files>` lints. The whole repo isn't lint-clean yet, so CI lints only the files a PR changes. Keep files you touch clean.
- Don't run Prettier over whole files: most of the repo isn't formatted with it, and the diffs get noisy.

## Convex

- New modules must appear in `convex/_generated/api.d.ts`. `npx convex dev` regenerates it; without a deployment, add the
  `import type * as x from "../x.js"` line and the `"x": typeof x` entry by hand, in alphabetical order.
- Backend tests live in the `convex/` root (`convex/foo.test.ts`), use `convexTest(schema, import.meta.glob("./**/*.ts"))`,
  and sign in with `t.withIdentity({ subject: "<token>|s" })` after inserting a `users` row with `tokenIdentifier: "<token>"`.
  Stub network calls with `vi.stubGlobal("fetch", ...)`.
- Admin-only functions call `requireAdmin(ctx)` from `convex/admin/helpers.ts`. Users are looked up by
  `stableToken(identity)` on the `by_token` index.
- Call `markStatsDirty(ctx)` (`convex/stats.ts`) after adding or removing ads or products in bulk.
- Read with `.withIndex(...)`, not `.filter(...)`; paginate or `.take(n)`. Files using Node APIs start with `"use node"`.
- Pure logic goes in `convex/lib/*.ts` and is unit tested there; the Convex function files call it.
- Crons are in `convex/crons.ts`. Daily imports run through `internal.importRuns.run` ({ job }), which records each run (counts, errors,
  "not set up") for Admin → Daily imports; a new import job returns `{ ..., errors: string[] }` or `{ notConfigured: "…" }`
  and catches per-country/niche failures instead of throwing.

## Accounts

- Email sign-in and sign-up go through the AdSpy Pro backend on Render (`ADSPY_BACKEND_URL`, default
  https://adspypro.onrender.com): `convex/adspyAuth.ts` + `convex/lib/adspyBackend.ts`, Convex Auth provider `"adspypro"`.
  Each backend user id is linked to one app user; never link by email alone (anyone can register any email there).
- "Continue with Google" also gets a backend account (`syncGoogleAccount`): new emails are registered with a random
  password and linked; emails already on the backend are not linked (unverified owner), only their token is kept.
  The token comes from `POST /user/login?loginFrom=google`; `ADSPY_BACKEND_SERVER_KEY` adds an `x-server-key` header.
- The plan comes from the backend's `/user/checkSubscription` on every sign-in. Its `isUser` middleware reads
  `authorization: <AUTH_SECRET_KEY><token>`; the key is the Convex env var `ADSPY_BACKEND_AUTH_KEY` (never commit it).

## Launch site (clone.adspypro.net)

- Launch and Page Builder also run as a separate site on their own host, `clone.adspypro.net` (`CLONER_HOST` in `src/lib/cloner.ts`, env `VITE_CLONER_HOST`):
  the same Vercel project, build and Convex backend (accounts, plans and data are shared; browser sign-in is per host, so people sign in once on each).
  `src/main.tsx` picks `ClonerApp.tsx` (routes `/launch`, `/page-builder`, own shell `pages/cloner/ClonerLayout.tsx`) when `isClonerHost()`; locally try
  it with `?shell=cloner` (remembered for the tab, `?shell=main` off). The pages are the dashboard's own: `/dashboard/launch` and `/dashboard/page-builder`
  links map to the short paths, every other `/dashboard/...` link opens on the main site (`MainSiteRedirect`). The main dashboard keeps both pages too.
- Builder (`/dashboard/page-builder`, `?mode=landing|product|store`; `page-builder/page.tsx`): three tabs. Landing page = Screenshot to page (below);
  Product page = Launch's "Launch from a link" and Full store clone = Launch's "Mirror a page", both the shared `launches/_components/LaunchStarter.tsx`
  (`show="link"|"mirror"`; the Launch page shows both). They need the Shopify store and Pro, and their results are on the Launch page. Shopify's
  return after connecting from the Builder lands on `/launch/shopify-callback`; the page to mirror is kept in sessionStorage and filled in again there.
  Up to 10 products: the landing builder takes `MAX_PAGE_PRODUCTS` (10); a Full store takes its own product + up to 9 extras ("More products" box, `MAX_STORE_PRODUCTS`),
  started after the store as mode "page" launches (`src/lib/launchExtras.ts`). Each extra counts one Pro product launch; only `extrasThatFit` start, the rest are skipped with a message.
  Supplier video + reviews: an imported AliExpress product keeps its listing video (`importedProducts.videoUrl`, from the affiliate API `product_video_url` or the Apify reader) and `launchProductInput` adds it as VIDEO media (the theme gallery shows it); `launch.start` defaults `reviewsUrl` to the product's own AliExpress link, so supplier reviews show on the home and product pages without pasting a link. Their competitor's own videos and reviews are never copied (`pageMirror.ts`, `siteMirror.ts`). Their video and review sections are mirrored as empty slots (`video` in `MirrorSection`/`HomeSection`; our `sections/video.liquid`, Dawn's own `video`; home gets `testimonials` + `reviews`): hidden from shoppers until the owner adds a video or reviews in the theme editor.
- AI model choice on the Launch site (`AiModelPicker` in the `ClonerLayout` header, `convex/aiModel.ts`, `users.aiModel`): Claude (default) or Kimi, the user's own pick. `claudeClient(provider)` sends every call straight to Kimi (`askKimi`) when it is "kimi" (needs `KIMI_API_KEY`; the picker disables it without); Launch (`launchRun`, via `launch.context`'s `provider`), Builder pages (`screenPagesAi.run`) and Match a screenshot use it. Other AI features stay on Claude with the Kimi fallback.
- `vercel.json`: a host-conditional rewrite sends `/` on that host to the app (not the landing page) and adds `X-Robots-Tag: noindex`.
- Sign-in and Shopify return to the site they started on: Convex Auth `callbacks.redirect` and `shopifyApp.startInstall({ origin })` use `convex/lib/siteOrigins.ts`
  (only the main site `SITE_URL` and `CLONER_URL`, default https://clone.adspypro.net; never another host). Google and Shopify call back to `.convex.site`, so
  neither needs the new domain registered. Set the Convex env `CLONER_URL` if the host differs.

## Plans and payments

- Free (first 10 results of each list) and Pro: €35 monthly or €360 yearly (€30/month), one payment per period,
  renewed automatically (saved card, `proBilling`) unless turned off in Settings. Backend `/subscription/pay` multiplies the amount by 12 for yearly, so we send 3000 for yearly.
- Flow (`convex/proPlan.ts`): backend `POST /subscription/pay` creates the PaymentIntent (amount set on the server) →
  the browser pays with Stripe Elements (`src/components/billing/ProCheckoutDialog.tsx`) → `confirmProPayment` checks the
  PaymentIntent with Stripe (`STRIPE_SECRET_KEY`, same Stripe account as the backend), uses it once (`proPayments`), then
  calls `POST /subscription/start`. `/user/checkSubscription` is re-read hourly (cron) and when the dashboard opens
  (`refreshMyPlan`, every 2 min at most); its HTTP status decides (200 = Pro, 404 = Free). On a 404 with auto-renew on,
  the saved card is charged off-session (once per period, idempotency key) and `/subscription/start` renews it.
- The backend token from sign-in is kept server-side in `backendSessions`; never send it to the browser.

## Environment and secrets

- Convex env vars are set per deployment: Convex dashboard → **Production** deployment → Settings → Environment Variables.
  Project "Default Environment Variables" don't reach the existing production deployment.
- Never ask for API keys, client secrets or tokens in chat. Tell the user where to set them.
- Claude API calls go through `claudeClient()` in `convex/lib/claudeClient.ts` (it adds the workspace header).
- With `KIMI_API_KEY` set (optional `KIMI_MODEL`, default `kimi-k2.6`), a Claude call that fails for billing, overload, rate limits
  or an outage is answered by Kimi instead (`convex/lib/kimiFallback.ts`). Calls with tools or streaming stay on Claude.
  Ask AI (`assistant.ts`) uses tools, so on those errors it looks up products, ads (and stores, if asked) for the last message first
  (`lib/assistantFallback.ts`: words, named niche, top by score if nothing matches) and Kimi answers from that data without tools.
  A theme, app or pixel the question names (`matchTech`, against list_store_tech's values) filters the stores looked up.

## Billing (Stripe)

- Checkout, the billing portal and the webhook are in `convex/commerce.ts`; plan rules in `convex/lib/billing.ts`;
  the user's plan is stored by `convex/billing.ts` and read with `billing.myPlan` (`useUserPlan()` in the app).
- Convex env vars (Production deployment): `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, and one price ID per plan:
  `STRIPE_PRICE_{STARTER,PRO,AGENCY}_{MONTHLY,YEARLY}`. A plan whose price isn't set shows "isn't available yet".
- Stripe webhook endpoint: `https://<deployment>.convex.site/stripe/webhook`, events
  `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`.
- Trials are 7 days without a card (`payment_method_collection: "if_required"`); no card by day 7 cancels.
- Access: trialing, active and past_due keep the plan; admins always get Agency.
- Result limit: free and trialing accounts see the first 10 results of each list (`resultLimit` in `convex/lib/billing.ts`,
  applied by `limitedPage` / `resultLimitFor` in `convex/lib/access.ts`); active and past_due subscribers and admins see all.

## Data

- Ads come from source syncs (`convex/sources`, `convex/adlibrary`, `convex/nexscope`) and admin CSV imports (`source: "csv_import"`).
  All rows of one CSV import share its `firstSeenAt`; Admin → Ads can remove the last import.
- Scraped CSVs often miss columns (likes, impressions, prices). Check which columns are filled before importing.
- Product photos from ads: TikTok/Facebook CDN links are signed and expire (`lib/imageExpiry.ts`; the app shows a placeholder rather than
  request an expired one). When the daily ad media copy (`adMediaAction.ts`) stores an ad's picture, a linked product whose `imageUrl` is
  missing or signed gets our copy (`adMedia.saveHosted`); `deleteHostedMedia` keeps a picture its product shows. `adMedia:repairProductImages`
  ({} from the dashboard) fixes older products and logs how many have no copied ad picture.
- Ad spend estimate (`convex/lib/euSpend.ts`, app side `src/lib/euSpend.ts`): an ad with EU reach (`audience.totalReach`, Meta's DSA data)
  shows spend = reach ÷ 1,000 × CPM, like Minea ($9) and WinningHunter ($11); others keep their source's `spendEstimate`. The CPM is the user's
  (Ad Spy → CPM box, localStorage `adspy-cpm`, default 9) and goes to `ads.list` as `cpm` for the spend filter. "Highest est. spend" sorts by
  the `by_eu_reach` index. `ads.advertiserReach` totals an advertiser's EU reach over the ads we have (ad page line).
- EU reach sources: the daily Apify import (`apify.ts`, curious_coder scraper) asks for ad details (`scrapeAdDetails`) in EU/UK countries and
  saves `aaa_info.eu_total_reach` + the age/gender/country split as `audience` (`metaAudience`), like the official Meta API import, without
  its 60-day token. `APIFY_COUNTRIES` defaults to DK,SE,DE,NL,FR (`DAILY_COUNTRIES`, ~$1.15/day; "off" stops it). AdLibrary's API needs
  their Business subscription (HTTP 401 otherwise).
- Voiceover (under a "Write my version" script, `Voiceover` in `AdVideoAnalysis.tsx`; `voiceover.ts`, `lib/voiceover.ts`): ElevenLabs
  (`ELEVENLABS_API_KEY`, model eleven_multilingual_v2, so any voice speaks the script's language) reads the voice-over lines (max 1,500 chars);
  the MP3 goes to file storage (`voiceovers`, newest 20 per user kept). Voices from GET /v1/voices (premade first). Daily `VOICEOVER_RUNS`.
  Apify's free Edge-voice actor failed from Apify's servers and Kokoro has no Nordic languages, so they aren't used.
- Video transcripts (`transcripts.ts`, Deepgram, `DEEPGRAM_API_KEY`) show on the ad page ("What's said", `AdTranscript.tsx`) with the spoken hook;
  Translate (`transcriptsAi.translate`, languages in `lib/transcriptLanguages.ts`) keeps each language on the ad (`transcriptTranslations`), so a
  language is translated once for everyone; a new one counts against the AI daily limit.
  Video ads without one get "Transcribe video" (ad page and pop-up, `transcripts.transcribe`): saved on the ad for everyone, tries
  `hostedVideoUrl` when the source link fails, daily limit per user `TRANSCRIBE_RUNS` (`lib/deepgram.ts`, counted in `transcribeRuns`).
- Video analysis (ad page → "Why this video works", `AdVideoAnalysis.tsx`): `videoAnalysis.start` claims a run and schedules `run`, which sends
  the ad's video (hostedVideoUrl first) to Apify's `tubetext/video-ad-analyzer` (~$0.05, ~1 min; failed ads are free): hook, angle, offer, beats,
  shot list, pacing (`lib/videoAnalysis.ts` readAnalysis). Kept per ad for everyone (`videoAnalyses`); per-user daily `ANALYZE_RUNS`
  (`analyzeRuns`), all users `VIDEO_ANALYSES_PER_DAY` (default 100); needs `APIFY_TOKEN`. "Write my version" (`videoAnalysisAi.writeVariant`):
  Claude writes a script + shot timeline for the user's product on that structure (not saved, AI daily limit).
- Remake this winner ("Make the video" under that script, `RemakeVideo.tsx`; `remake.ts`, pure rules in `lib/remake.ts`, fal client `lib/fal.ts`):
  the user picks one of 8 synthetic AI actors (`public/actors/<id>.jpg`, AI-generated, never real faces), a voice and a product photo
  (uploaded to storage). Scripts of up to 40 lines (`MAX_LINES`); voiced lines become segments, talking lines in a row joined into one: the first and talking lines are the actor (fal `fal-ai/bytedance/omnihuman/v1.5`,
  portrait + that line's ElevenLabs MP3, lip-synced, $0.16/s, 1080p under 30 s of audio else 720p, with a selfie-UGC `ACTOR_PROMPT`), up to 2
  product-scene lines are product shots (fal Seedance image-to-video, 1080p). Compose cuts each actor clip and its voice to fal's real clip length
  (`videoSeconds`, OmniHuman's `duration`), not the MP3 estimate. "Make it again free" (`remake.redo`): one free redo per finished video
  (`redoOf`, charged 0 s, `freeSeconds` = the original's charge for the voice-length check), same script/photo, optionally another actor or
  voice (same voice = recorded lines reused); a failed free redo can be tried again (`latestForAd.redoId`).
  `remakes` rows go voicing → rendering → composing → done | failed; `advance` does one step and reschedules itself every 10 s; fal's
  `ffmpeg-api/compose` joins the clips and the MP4 is copied into storage (fal links expire). Older than 20 min = failed. Needs `FAL_KEY`
  (and `ELEVENLABS_API_KEY`); `FAL_ACTOR_MODEL` / `FAL_PRODUCT_MODEL` override the models. Allowance: AI-video seconds a month per tier
  (`REMAKE_SECONDS`: trial 15, paid 60, free 0, admin unlimited; env `REMAKE_SECONDS_PAID/_TRIAL/_FREE`), then bought seconds: Pro buys
  packs (`remakeTopUp.ts`, `RemakeTopUpDialog.tsx`, €9 for 30 s, env `REMAKE_PACK_SECONDS/_CENTS`; PaymentIntent made here with no redirect
  methods, checked with Stripe, one `remakeTopUps` row per payment; bought seconds don't expire). A remake is charged its estimated seconds
  at start (`monthlySeconds` + `extraSeconds`); failed and lost ones don't count. All users `REMAKES_PER_DAY` (default 30); one running per user.
  The finished video says to mark it as AI-generated when run as an ad.
- AI Studio (`/dashboard/studio`, `src/pages/dashboard/studio/`; tab in `?tab=remake|playground|videos`, ad in `?ad=`): the ad page's
  AI tools moved here ("Remake an ad" renders `AdVideoAnalysis` for the ad; the ad page only links to it, `OpenInStudio`, video ads only).
  Playground (`studio.ts`, rules in `lib/studio.ts`): a prompt + optional product photo (first frame) → a clip from a fal model
  (`STUDIO_MODELS`: Kling 2.5 Turbo ×0.5, Kling 3 Pro ×1, Seedance Pro ×1, MiniMax H3 Turbo ×0.5; ×N = allowance seconds per clip second,
  fal price against OmniHuman's $0.16/s). `studioClips` rows go rendering → done | failed; `advance` submits, polls every 10 s, copies the MP4.
  Clips share the remake seconds (`balance` reads both tables) and the one-running-at-a-time lock; daily caps are per kind
  (`checkCanStart(..., kind)`): clips 20 a user (`STUDIO_CLIPS_PER_DAY`) and 300 for everyone (`STUDIO_CLIPS_ALL_PER_DAY`), failed ones included. Re-roll = start again with a new
  seed (Kling has none). My videos = `studio.mine` (done remakes + clips). Veo is left out: fal retires Veo 3.1 on 2026-11-17.
  Product photos: after uploading to `remake.uploadUrl` the page calls `remake.claimUpload` (table `uploads`); `remake.start` and `studio.start`
  only take the user's own photo. A video or clip that finishes after the 20-minute mark stays failed and free. `studio.ad` reads the
  Remake tab's raw `?ad=` text (`normalizeId`), so a broken link shows "Ad not found".
- Saved searches (Ad Spy, Products, Winners: `SavedSearches` in `src/components/filters.tsx`) are on the account (`savedSearches.ts`, table
  `savedSearches`, `page` = the page's storage key, 20 per page). A browser's older localStorage ones are copied once (`importLocal`, flag
  `<key>.onAccount`); names already on the account win.
- Collections (`collections.ts`, Saved → Collections, `?collection=<id>`): named folders of ads, stores and products (`collections` +
  `collectionItems`, kind + refId), separate from Save and the store watchlist. 50 per user, 500 items each; the "Collection" button
  (`src/components/AddToCollection.tsx`) is on the ad pop-up and page, store pop-up and product page. Product merges move items (`moveProductItems`),
  and a product in a collection isn't deleted when it loses its ads. Adding an ad hosts its media like a saved ad.
- AI data tools (`lib/aiTools.ts`, shared by Ask AI `assistant.ts`, agents `agentRunner.ts` and the MCP server `mcp.ts`): search_ads,
  search_products, search_stores (`stores.listInternal`: name, niche, country, theme/app/pixel, ads running, revenue floor), list_niches and
  list_store_tech (`stores.techOptionsInternal`). Search tools' `limit` is capped at the customer's result limit (`capLimit`).
- Store tech (`storeTech.ts`, `lib/storeTech.ts`): the daily "storeTech" job reads up to 60 listed stores' home pages (plain fetch, no browser)
  and saves theme, apps and pixels on `stores.tech` (again after 30 days; a failed read keeps the last good one). A Store Inspector run copies
  its result onto the store with the same `host`. Stores page filters Theme / Uses app / Pixel (`stores.list` theme/app/pixel, options from
  `stores.techOptions`); stores not read yet don't match them.
- Offer Search (`convex/offerSearch.ts`, `/dashboard/offer-search`) searches Meta's Ad Library for an offer in the country's
  language through Apify (trigger "offer", counted against `APIFY_DAILY_BUDGET_USD`); its ads also land in Ad Spy.
  Same search within 6h is answered from the last one. Phrases per language: `convex/lib/offerSearch.ts` (up to 3 short forms dropshippers
  write, searched as exact phrases, `keyword_exact_phrase`; 150 ads a search). Only ads showing the searched offer are kept (`adShowsOffer`:
  its offer tags or the searched words; the daily research keeps any offer). Each Shopify store is typed (`storeType`): Hero store (≤15
  products, ≤3 types), Niche dropship (≤80, ≤8), General store, or Brand/retailer (big brands, non-Shopify), from /meta.json's
  published count, /products.json (types, share on sale, ™ titles, a default vendor like "Mijn winkel") and its home page's dropship apps
  (Loox, Ali Reviews, Parcel Panel, Track123, Trackpanda; DSers/AutoDS/CJ/Zendrop/Sell The Trend/Spocket count double), plus urgency ads,
  a ≥30% discount and an AliExpress match; reasons shown on the card. Users' searches (not the daily research) match the main product of
  up to 15 likely stores on AliExpress automatically (picture search, `aliexpressImage.claimForSearch`, its own daily cap
  `OFFER_PICTURES_PER_DAY`, default 100, apart from the product pages' `PICTURE_LOOKUPS_PER_DAY`): the match most people buy, else the
  middle price of the 3 cheapest (`bestSupplierMatch`), and the markup (store price in USD ÷ supplier). "Find more stores (+150 ads)" (`offerSearch.findMore`, once per offer
  search, counts as a search via `moreAt`; a failed one can be tried again) runs the offer's `more` phrases and merges new stores in
  (`mergeStores`, up to 80).
  Offers: 8 (`OFFERS`: + 2nd item half price, Flash sale, Cash on delivery) in 13 languages (+ fi, it, pl, pt, ar) across 21 countries (+ IT, PL, PT, AE, SA;
  FI is Finnish). The daily research and Meta import stay on `DAILY_OFFERS` / `DAILY_COUNTRIES` (the original 5 and 16) so their spend does not change.
  Stores get `scalingScore` (new ads in the last `FRESH_DAYS`=14 `freshAds`, cloned copies, log EU reach, ad count; old-ads-only loses 10; `SCALING_FROM`=25)
  and `storeTrend` flags (New / Scaling / Stale); "Scaling fastest" sort, and the default sort ranks by it within a store type. `NOT_A_STORE` drops
  ads linking to social/link pages, marketplaces, big retailers and software/travel advertisers. "Find other sellers of these products" on an offer
  search = `offerSearch.start` with `topProductNames` (made-up names of the top likely stores' main products) as keywords: one loose search.
  "Who else sells this" on a product is a country menu opening a panel: search words = the product's made-up name if it has one
  (`inventedName`: ™/® or CamelCase, not the store's name; dropshippers keep it across countries) + shop words from Claude Haiku
  (`whoElse.keywords`, from the name and its AliExpress match, AI daily limit), editable. "Search Meta in <country>" =
  `offerSearch.start` with `keywords` + `productImage`: a loose search (`keyword_unordered`, row `loose`) that keeps every ad, then
  `whoElse.matchPictures` (Node, scheduled) compares up to 3 ad pictures per store with the product photo (Voyage vectors,
  `pictureMatch` 0-100) and saves `match` on each store; results open on "Same product" (match >= `SAME_PRODUCT_MATCH`, 60) by
  best match. Tested 2026-10-22: Meta's keyword search reads ad text only, so generic words ("Schwitzweste") find little; made-up
  names find real sellers among much noise, which the picture check filters. Without a photo, ads need half a keyword's words. Results open on "Likely
  dropshippers" sorted hero → niche → general, then EU reach.
  Each found store (top 40) gets: EU reach (EU/UK searches, from the scraper's ad details, no extra cost; spend = reach × the user's CPM in
  the app), Shopify + currency + country from `/meta.json`, and up to 2 products its ads link to from `/products/<handle>.json` (name, price,
  compare-at, photo). The results (`offer-search/_components/StoreResults.tsx`, `filterStores`) filter by Shopify / ads / days running and sort
  by ads, days or EU reach. Quick actions: Track store and Collection (`ensureStore` adds the store to `stores`, source "offerSearch", only
  when used), Find on AliExpress (`aliexpressFor`, picture search on the product photo, `PICTURE_LOOKUPS_PER_DAY`), In Ad Spy (`?q=`).
  Offer research (Admin → Offer research, importRuns job "offerResearch", 09:50 UTC): every offer's main phrase in every Offer Search country,
  `OFFER_RESEARCH_ADS` ads a day in all (default 1,000, ~$0.75; "off" stops it), one run per country, within `APIFY_DAILY_BUDGET_USD`.
  Saved as `offerSearches` rows with `daily` = the day and no user (`research` query, admins only).
  The daily Meta API import (`metaAdLibrary.ts`) also searches each offer's phrase per country (`META_OFFER_SEARCH=off` stops it);
  Ad Spy's Offer filter reads the ad text with `convex/lib/offerTags.ts`.
  Each run first asks Meta's debug_token when META_ACCESS_TOKEN ends (`metaToken.ts`, `lib/metaAdLibrary.ts` readTokenDebug: the earlier of
  expires_at and data_access_expires_at), saved in siteStats "metaToken" and shown under the Meta row in Admin → Daily imports; in its last
  7 days (or once dead) every admin gets one in-app alert a day (`admin_alert`, users `by_role` index). A long-lived user token lasts ~60 days.
  Dates + impressions: the form's "Ads started from / to" (`dateFrom`/`dateTo` on `offerSearches`, cleaned by `cleanDates`) go to the Ad Library URL as `start_date[min|max]`, are part of the cache key and also filter the ads (`startedIn`); the results' "Impressions" filter (`minReach` in `filterStores`, EU/UK reach only) shows when the search has reach.
- Launch → "Mirror a page" (Full store, `mirrorUrl`; UI names: Mirror, Inspect, Watchlist, AdSpy score): launchRun reads that product page with Store Teardown (`lib/pageFetch.ts`),
  `lib/pageMirror.ts` turns it into a plan (section order, bundle deals as items + % off, buy-box extras) saved as `launches.mirror`;
  both themes' product templates follow it and the bundle discounts use its quantities (`bundleQty`). Structure only, never text or photos.
  A home page link (or the product page's store) also copies the home page: `lib/siteMirror.ts` maps its sections to ours (`mirror.home`, incl. the
  `timeline` and `marquee` sections) and reads its colors and Google fonts (`mirror.look` → theme settings `custom_head_font`/`custom_body_font`); our theme only, not Dawn.
- Launch → "Special requests" (`launches.wishes`): added to every AI brief in launchRun; for a Full store (Dawn: colors and corners only) a small request reads
  look changes from it (`lib/designWishes.ts`, saved as `launches.design`), applied over the style and a mirrored look.
- Launch → "Match a screenshot" (Full store): `screenshotLook.read` reads a screenshot's colors, fonts and shapes before launch; `launch.start`
  saves it as `launches.look`, and launchRun merges the special requests' look over it (`mergeDesign`) into `launches.design`. Dawn takes colors and corners, not fonts.
- Screenshot to page (`/dashboard/page-builder`, `screenPages.ts` + `screenPagesAi.ts`, prompts in `lib/screenPage.ts`): a screenshot (cut into up to 6
  parts by `src/lib/screenshotParts.ts`, kept in storage) becomes one Tailwind HTML file; changes in plain words, one-step undo. Optional products (up to 6, read by `productImport.importLink` into importedProducts, `screenPages.productIds`) replace the screenshot's: names, `shownPrice` (store currency), photos and links go into the brief (`productsBrief`). Daily limit per tier
  (`SCREEN_PAGE_RUNS`, counted in `screenPageRuns`) plus the shared AI limit. The preview iframe is `sandbox="allow-scripts"` only: never give AI HTML the app origin.
- Launch → "Sales page from a link" (`launches/_components/SalesPageStarter.tsx`, modeled on Sternify): a product link (read by `productImport.importLink`) + a page type
  (`PAGE_KINDS` in `lib/screenPage.ts`: listicle, advertorial, long sales page) → `screenPagesAi.write`, a `screenPages` row with `kind` and no screenshot;
  `run` uses `WRITE_PAGE_SYSTEM` + `writePrompt` instead of the screenshot prompts. It opens in the Builder (`?id=`), with the same changes, undo, limits and Publish to Shopify.
  The cloner site's `/dashboard/...` redirects keep their query (`ShortPath` in `ClonerApp.tsx`).
  Page types include "homepage". "Start from a template": 17 `PAGE_TEMPLATES` (`lib/pageTemplates.ts`; 8 product pages, 4 listicles, 2 advertorials,
  3 homepages, by category) give the brief a section order and a look (`templateBrief`, saved as `screenPages.template`). They follow common DTC
  page structures modeled on Sternify's gallery, with our own names and looks: never a real brand's name, colours or signature design (a test checks
  the names). Proof sections (experts, awards, studies, stats, founder) only use facts the product or the notes give.
  The picker draws each template (`TemplatePreview.tsx`, blocks and colours from `lib/templatePreview.ts`: `previewBlocks` reads the section sentences, `PALETTES` one per template id, a test checks every template has one) as a layout sketch with a larger view and "Use this template".
  Real examples: `templateSamplesAi.generateAll` (internal; `npx convex run --prod templateSamplesAi:generateAll`, one page a minute, `{"force":true}` rewrites all) writes each template once for an invented demo product (`lib/templateSamples.ts` `DEMO_PRODUCTS`, `SAMPLE_NOTES`: placeholder review cards, never made-up reviews) into `templateSamples`; the picker's larger view shows it in a sandboxed iframe first. Every template has a reviews section; a new sales page with no reviews link uses its AliExpress product's own reviews (`screenPagesAi.run`).
- Reviews from any link (Launch's Reviews box, Relaunch, Sales page from a link): `lib/pageReviews.ts` readReviews takes up to 3 links: AliExpress
  through its reviews API, any other page (Amazon, another store, Temu…) through `lib/anyReviews.ts`: schema.org JSON-LD, Judge.me's rendered widget,
  else Claude Haiku copies reviews from the page text and only those whose words are on the page are kept (`verifiedFromText`). Every review keeps
  `source` ("Amazon", "nordicstore.dk"); `SupplierReviews.source` "page" + `from` makes both themes say "N reviews from buyers of this product on
  Amazon" and "Buyer on Amazon" (locale keys `reviews_source_from`, `reviews_on`, `rating_count_from`). Never shown as the store's own customers.
  Sales pages quote them word for word with their source (`reviewsBrief`) and write no reviews without them; advertorials carry an "Advertisement" label.
- Store tools (`/dashboard/tools`, Launch site `/tools`, `?tab=`; `tools/page.tsx`, modeled on Sternify's modules): for a store on our AdSpy theme (the live
  theme or one a Full store launch installed; `OUR_THEME_MARK` tells it apart). `storeTools.ts` reads and writes the theme's JSON with the Admin API,
  pure edits in `lib/storeTools.ts`: Banners → `sections/header-group.json` announcement bar (text, link, colors, `starts`/`ends` days; seasonal
  `BANNER_PRESETS`), Cart drawer → `config/settings_data.json`, Bundles / Upsells / Gifts → `templates/product.json` blocks. Bundles makes one automatic
  discount per deal (any products count toward the quantity) and Gifts a buy-X-get-the-gift BXGY discount, replacing the last ones (`storeTools` table).
  A module needing newer theme code (banner colors, the gift's product + "Add free gift" button) first brings an older AdSpy theme's liquid/CSS/JS up
  to date and fills missing translations (`updateCode`); templates and settings stay the store's. Analytics reads the last 7/30/90 days of orders
  (amounts and products only): AOV, items per order, orders with a bundle deal, add-on or gift, top products.
  Image Lab (`imageLab.ts`, `imageLabData.ts`): photos of the user's product (read by `productImport.importLink`) in a style (`IMAGE_STYLES`) from
  its real photo with Gemini (`GEMINI_API_KEY`, like Launch's AI photos); `IMAGE_LAB_RUNS` a day (free 0), newest `IMAGE_LAB_KEEP` kept.
- Both take a link too: `pageShots.take` runs Apify's free `apify/screenshot-url` (full page, 1280 wide, ~20 s, ~$0.003) and returns the PNG to the browser,
  which cuts it like an upload. Daily limit `LINK_SHOTS` (table `pageShots`); needs `APIFY_TOKEN`. A sticky header can show up mid-image (scroll artefact).
- Publish to Shopify (`screenPagesShopify.publish`, pure parts in `lib/landingShopify.ts`): a Shopify page (templateSuffix `adspy-landing`) with
  the HTML as its body. Three theme files (`LANDING_FILES`, generated from `shopify-theme/` by build-theme.mjs and in both theme folders) go into
  the live theme with `themeFilesUpsert`: layout `adspy-landing` (the page as a whole document, `content_for_header` put into its head for
  analytics and pixels), the page template, and section `adspy-landing-home`. `asHome` writes `templates/index.json` pointing at the page, after
  saving the theme's own in `homeBackups` (never a landing one); `restoreHome` writes it back. Links that go nowhere (`#`) are pointed at the
  store's menu, collections, pages and products by a small AI request, only to paths the store has. If Shopify refuses the files, the error
  (code TEMPLATE_NEEDED) carries them for the user to add by hand, and no page is made. Publishing again updates the same page.

- Page fetching (`lib/pageFetch.ts` fetchPage, used by Store Inspector, Mirror a page and Import from link): a plain fetch first; a bot check, an
  empty script-built page or a 403/429/timeout goes to our own browser, `api/render.ts` (headless Chrome on Vercel: puppeteer-core +
  @sparticuz/chromium, kept in step; vercel.json includeFiles names its real .pnpm folder with the version, since Vercel rejects symlinked paths; POST {url, markdown?}, `Authorization: Bearer RENDER_SECRET`, refuses private addresses). Needs
  `RENDER_SECRET` set to the same value in Vercel and Convex (optional `RENDER_URL`). Datacenter IPs: sites that block servers (AliExpress) stay on Apify.

- Store Inspector → Store age: the Wayback Machine CDX API (free, no key, slow: 8–30 s, asked alongside the pages, 35 s timeout) gives the
  first/last saved copy and one per year (`lib/storeHistory.ts`, `Inspection.history`; null = archive didn't answer, cached like the rest).
- Selling calendar (dashboard home, `SellingCalendar.tsx`): gift and deal days per country computed in `lib/sellingCalendar.ts` (Mother's/Father's
  Day rules differ per country; `readyBy` = when ads should run) plus public holidays from Nager.Date cached in `publicHolidays` (`sellingCalendar.load`,
  30-day refresh). The app merges them (`upcoming`) because a query doesn't re-run when the date changes.
  Countries: every Nager.Date country plus AE/SA (`lib/calendarCountries.ts`, a snapshot of its AvailableCountries); flags and names come from
  the browser (`flagOf`, `anyCountryName` in `src/lib/countries.ts`). REST Countries v3 is retired and v5 needs a key, so it isn't used.
- Exchange rates (`currency.ts refreshRates`, daily): the ECB's XML, else the same ECB rates from Frankfurter (api.frankfurter.dev/v1, no key);
  `withPegged` adds the dollar-pegged Gulf currencies (AED, SAR, QAR, BHD, OMR, JOD) the ECB doesn't publish. `toUsd(p, usdRates)` uses today's
  rates when an action passes them (`internal.currency.allRates`); the table in `lib/priceParse.ts` is only the fallback.

- Store Inspector → Google & YouTube ads (`googleAds.forStore`, `lib/googleAds.ts`): Google's Ads Transparency Center through ScrapeCreators
  (`SCRAPECREATORS_API_KEY`, header x-api-key; Google has no official API). `/v1/google/company/ads?domain=…&get_ad_details=true` costs 25 credits
  (~$0.05); answers kept 24 h per store and platform (`googleAdLookups`), per-user daily limit `GOOGLE_AD_LOOKUPS` (`googleAdRuns`).
- Search by image (`imageSearch.search`, `ImageSearchDialog.tsx`): Claude names the product for a word search, and alongside the photo itself is
  matched: a Voyage vector (same as Looks similar, `VOYAGE_API_KEY`) against `adEmbeddings` → "Ads with a look-alike image" (`adEmbeddings.adsForHits`,
  `pickSimilar`), and Apify's AliExpress picture search → "On AliExpress" (photo kept in storage only for the call; counted in the
  `PICTURE_LOOKUPS_PER_DAY` cap via `aliexpressImage.claimDay`). Either part quietly returns nothing when not set up or failing.
- Suppliers by picture (`aliexpressImage.findByPicture`, `lib/aliexpress.ts` fromPictureSearch): when a product page opens, Apify's
  `dev00/alibaba-1688-aliexpress-reverse-image-search-api` runs AliExpress's visual search on `products.imageUrl` (~$0.006, ~5 s) and the top 5
  look-alikes (parts under 10% of the price dropped) are saved as `pictureMatches` for everyone; again after 30 days (7 if none found).
  `PICTURE_LOOKUPS_PER_DAY` (default 300, counted in `supplierLookupUsage` as `picture:<day>`). Shown first in Suppliers; they don't set the cost.
- CJ Dropshipping (`cj.ts`, `lib/cj.ts`, `CJ_API_KEY`; optional `CJ_LOOKUPS_PER_DAY`, default 500): a second supplier. A product page without
  `cjMatches` searches CJ's /product/listV2 by title once (retry after 7 days), matched like AliExpress. `cj.shipping` prices the best match
  to the user's target country (/product/query → vid, /logistic/freightCalculate), from a CJ warehouse in that country when it has stock,
  cached a week (`cjShipping`). CJ allows 1 request/second; the 180-day access token is kept in `cjAuth` and renewed with its refresh token.

- Store Inspector → domain registered (`domainInfo.registered`, Node: whois over TCP port 43): RDAP from IANA's bootstrap (rdap.org as backup;
  it blocks clients without a User-Agent) for .com etc.; whois for country domains without RDAP (`WHOIS_SERVERS`: .se, .dk, .no, …). .de
  publishes no dates. `DOMAIN_LOOKUPS=off` turns it off; tests set it because fetch stubs can't catch TCP.
- Store Inspector → Speed (`storeSpeed.check`, `PAGESPEED_API_KEY`, required: no key = 429): phone + desktop, 24 h cache per store (`storeSpeeds`).
- Product page → On YouTube (`youtube.productVideosFor`, `YOUTUBE_API_KEY`): a search is 100 of the 10,000 daily quota units, so
  `YOUTUBE_SEARCHES_PER_DAY` (default 90); saved on the product (`youtube`), refreshed after 14 days. The same Google key can serve PageSpeed.
- JustOne API (`justone.ts`, parsers in `lib/justone.ts`; `JUSTONE_API_KEY`, the lowercase `justone_api_key` works too; token in the
  `?token=` query, only answers with code 0 are billed): when a product page opens, `marketsFor` looks up AliExpress best sellers (by orders,
  in USD), Amazon in the user's marketplace (`amazonMarket`: target country or its nearest Amazon, DK → DE; price as shown, "bought last
  month"), the most-liked TikTok videos of the last 30 days and TikTok Shop (US), all saved on the product (`markets`, Amazon per country;
  `marketsChecked`), again after a week, a day after a failure (last good items kept). `JUSTONE_LOOKUPS_PER_DAY` (default 300) per kind for
  all users (`justoneUsage`). Shown by `products/_components/MarketsSection.tsx`. TikTok Shop page → "Search TikTok Shop" (`tiktokShopSearch`):
  live search, kept 24 h per word and region (`tiktokShopSearches`), per-user daily `TIKTOK_SHOP_SEARCHES`; JustOne's TikTok Shop covers
  US, BR, MX, JP and Southeast Asia only (UK/EU refused, and that refusal comes back as code 0). TikTok cover links are signed and expire.
  `justone:probe` (internal) tries any endpoint from the Convex dashboard; the endpoint list is https://docs.justoneapi.com/llms.txt.
- Screenshot to page → photos: placehold.co placeholders with a text get a Pexels photo (`lib/pexels.ts`, `PEXELS_API_KEY`, 200 searches/hour),
  cropped via Pexels' CDN params; credits saved in `screenPages.photoCredits` and shown with a link to Pexels (their API terms).

## Your store (Profit, Orders, Ad queue)

- Scopes: `read_orders,read_inventory,read_merchant_managed_fulfillment_orders` (SHOPIFY_SCOPES must equal `shopify-app/shopify.app.toml`,
  a test checks; deploy the app config with Shopify CLI). Older installs reconnect. No customer fields are read. Never ask for write_orders/customers.
- Profit (`profit.ts`, `lib/profit.ts`, `/dashboard/profit`): orders' financial fields only (no customer fields), per store day in the shop's
  time zone (`profitDays`); product cost = Shopify unitCost → AdSpy launch cost → CJ's real bill. Hourly cron recounts 2 days; ad spend is typed in
  per day and survives recounts. Yesterday's line goes into the morning digest (`renderProfitHtml`), which now also sends on profit-only days.
- Orders (`orders.ts`, `lib/orderTracker.ts`, `/dashboard/orders`): works with whatever fulfills the store (the owner's fulfillment app such as
  CJ, DSers, AutoDS or Zendrop, an agent, or by hand); AdSpy places no orders. `orders.load` reads the last 30 days live from Shopify (status,
  tracking, the app or location each order is assigned to; no customer fields, nothing stored) and flags late (paid, not shipped after
  `LATE_DAYS`), no tracking, slow (`SLOW_DAYS` on the way) and delivery problems. The old CJ autopilot's tables (cjOrders, cjLinks,
  orderSettings) are no longer written.
- Ad queue (`adQueue.ts`, `adQueueAi.ts`, `/dashboard/ad-queue`): published launches' ad kits become `adDrafts` (pending) when the page opens;
  approve / edit / reject; "Make variations" adds 3 AI drafts (AI daily limit). Nothing is posted anywhere.

## UI

- Components: shadcn/ui in `src/components/ui`, icons from `lucide-react`, toasts via `sonner`, charts via `src/pages/dashboard/_components/charts.tsx`.
- Filters use dropdowns (`src/components/FilterSelect.tsx`), not chip rows. The Products page starts in grid view.
- Back to a list keeps the user's place (`src/hooks/use-history-state.ts`): the dashboard scrolls inside `<main>`, so `useScrollMemory` in
  DashboardLayout saves its scroll per history entry and restores it on Back/Forward once the page is tall enough. List pages keep filters,
  search, view and how many items are loaded with `useHistoryState` / `useLoadedCount` (sessionStorage, per `location.key`); use them for new
  list state that should survive opening an item and coming back.
