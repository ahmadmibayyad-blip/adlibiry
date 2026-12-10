import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useAction, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Search, Tags } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api.js";
import type { Id } from "@/convex/_generated/dataModel.d.ts";
import { OFFER_COUNTRIES, OFFER_IDS, OFFERS, topProductNames, type OfferId } from "@/convex/lib/offerSearch.ts";
import { Button } from "@/components/ui/button.tsx";
import { Input } from "@/components/ui/input.tsx";
import { Spinner } from "@/components/ui/spinner.tsx";
import FilterSelect from "@/components/FilterSelect.tsx";
import { errorMessage } from "@/lib/errorMessage.ts";
import { cn } from "@/lib/utils.ts";
import { StoreResults } from "./_components/StoreResults.tsx";

// Offer Search: pick an offer and a country, AdSpy searches Meta's Ad Library in that country's language
// (convex/offerSearch.ts) and shows the stores running the offer, grouped by store.

const COUNTRY_OPTIONS = Object.entries(OFFER_COUNTRIES).map(([code, c]) => ({ value: code, label: c.name }));
export default function OfferSearchPage() {
  const [params] = useSearchParams();
  // A "Who else sells this" link (new ?words=) starts the form afresh, also when it's clicked on this page.
  return <OfferSearchForm key={`${params.get("words") ?? ""}|${params.get("country") ?? ""}`} />;
}

function OfferSearchForm() {
  const start = useAction(api.offerSearch.start);
  const recent = useQuery(api.offerSearch.recent, {});
  const [params, setParams] = useSearchParams();
  // "Who else sells this" (a store's product) opens here with ?country=&words= to search for that product.
  const words = params.get("words");
  const fromLink = params.get("country")?.toUpperCase();
  const [offer, setOffer] = useState<OfferId | "custom">(words ? "custom" : "bxgy");
  // Starts on the user's target country (onboarding / Settings) when Offer Search covers it, else Denmark.
  const mine = useQuery(api.onboarding.mine, {});
  const target = mine?.targetCountry;
  const [picked, setCountry] = useState<string | null>(fromLink && OFFER_COUNTRIES[fromLink] ? fromLink : null);
  const country = picked ?? (target && OFFER_COUNTRIES[target] ? target : "DK");
  const [extra, setExtra] = useState("");
  const [custom, setCustom] = useState(words ?? "");
  // Only ads that started running in these days (both optional).
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [busy, setBusy] = useState(false);
  const id = params.get("id") as Id<"offerSearches"> | null;
  const search = useQuery(api.offerSearch.get, id ? { id } : "skip");

  // Open the latest search when none is chosen.
  useEffect(() => {
    if (!id && !words && recent?.searches[0]) setParams({ id: recent.searches[0]._id }, { replace: true });
  }, [id, words, recent, setParams]);

  const run = async () => {
    setBusy(true);
    try {
      const r = await start({ country, ...(offer === "custom" ? { custom } : { offer }), ...(extra.trim() ? { extra } : {}), ...(dateFrom ? { dateFrom } : {}), ...(dateTo ? { dateTo } : {}) });
      setParams({ id: r.id });
      if (r.cached) toast.success("Someone ran this search in the last hours: here are those results.");
    } catch (err) {
      toast.error(errorMessage(err, "The search couldn't start"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 py-6 space-y-6">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <Tags className="w-6 h-6 text-primary" /> Offer Search
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          Find the stores running an offer in a country right now. We search Meta's Ad Library in that country's language and group the active ads by store.
        </p>
      </div>

      <div className="rounded-xl border border-border bg-card p-4 space-y-4">
        <div className="flex flex-wrap gap-2">
          {OFFER_IDS.map((o) => (
            <button
              key={o}
              type="button"
              aria-pressed={offer === o}
              onClick={() => setOffer(o)}
              className={cn(
                "rounded-full border px-3 py-1.5 min-h-10 sm:min-h-0 text-sm transition",
                offer === o ? "border-primary bg-primary/10 text-foreground font-medium" : "border-border text-muted-foreground hover:text-foreground",
              )}
            >
              {OFFERS[o].label}
            </button>
          ))}
          <button
            type="button"
            aria-pressed={offer === "custom"}
            onClick={() => setOffer("custom")}
            className={cn(
              "rounded-full border px-3 py-1.5 min-h-10 sm:min-h-0 text-sm transition",
              offer === "custom" ? "border-primary bg-primary/10 text-foreground font-medium" : "border-border text-muted-foreground hover:text-foreground",
            )}
          >
            My own words
          </button>
        </div>
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void run();
          }}
        >
          <FilterSelect label="Country" value={country} onChange={setCountry} options={COUNTRY_OPTIONS} active />
          {offer === "custom" ? (
            <Input className="h-10 sm:h-8 w-full sm:w-60" name="offer-words" aria-label="Your own offer words" autoComplete="off" value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="e.g. 3 for 2, in the country's language" />
          ) : null}
          <Input className="h-10 sm:h-8 w-full sm:w-56" name="product-word" aria-label="Product word (optional)" autoComplete="off" value={extra} onChange={(e) => setExtra(e.target.value)} placeholder="Product word (optional), e.g. hund" />
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground" title="Only ads that started running on or after this day">
            Ads started from
            <Input type="date" className="h-10 sm:h-8 w-40" name="date-from" aria-label="Ads started from" value={dateFrom} max={dateTo || undefined} onChange={(e) => setDateFrom(e.target.value)} />
          </label>
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground" title="Only ads that started running on or before this day">
            to
            <Input type="date" className="h-10 sm:h-8 w-40" name="date-to" aria-label="Ads started to" value={dateTo} min={dateFrom || undefined} onChange={(e) => setDateTo(e.target.value)} />
          </label>
          <Button type="submit" size="sm" className="h-10 sm:h-8" disabled={busy || (offer === "custom" && !custom.trim())}>
            {busy ? <Spinner className="w-4 h-4 mr-2" /> : <Search className="w-4 h-4 mr-2" />}
            Search
          </Button>
          {recent ? <span className="text-xs text-muted-foreground">{Math.max(0, recent.limit - recent.used)} searches left today</span> : null}
        </form>
        {recent && recent.searches.length > 1 ? (
          <div className="flex flex-wrap gap-1.5">
            {recent.searches.map((s) => (
              <button
                key={s._id}
                type="button"
                aria-pressed={id === s._id}
                onClick={() => setParams({ id: s._id })}
                className={cn(
                  "rounded-full border px-2.5 py-0.5 min-h-10 sm:min-h-0 text-xs transition",
                  id === s._id ? "border-primary bg-primary/10 text-foreground" : "border-border text-muted-foreground hover:text-foreground",
                )}
              >
                {s.country} · {s.offer ? OFFERS[s.offer as OfferId]?.label : s.phrases[0]}
                {s.status === "done" ? ` · ${s.stores}` : ""}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {search ? <Results search={search} /> : null}
    </div>
  );
}

type SearchView = NonNullable<FunctionReturnType<typeof api.offerSearch.get>>;

function Results({ search }: { search: SearchView }) {
  const head = (
    <p className="text-sm text-muted-foreground">
      {OFFER_COUNTRIES[search.country]?.name ?? search.country} · searched for {search.phrases.map((p) => `“${p}”`).join(" and ")}
      {search.dateFrom || search.dateTo ? ` · ads started ${search.dateFrom ? `from ${search.dateFrom}` : ""}${search.dateFrom && search.dateTo ? " " : ""}${search.dateTo ? `to ${search.dateTo}` : ""}` : ""}
    </p>
  );
  if (search.status === "running") {
    return (
      <div className="rounded-xl border border-border bg-card p-8 text-center space-y-2">
        <Spinner className="w-6 h-6 mx-auto" />
        <p className="font-medium">Searching Meta's Ad Library…</p>
        <p className="text-sm text-muted-foreground">This usually takes 1–3 minutes. You can leave this page; the results wait here.</p>
        {head}
      </div>
    );
  }
  if (search.status === "failed") {
    return (
      <div className="rounded-xl border border-border bg-card p-6 space-y-1">
        <p className="font-medium">{search.error ?? "The search didn't work."}</p>
        {head}
      </div>
    );
  }
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-semibold">
          {search.stores.length} {search.stores.length === 1 ? "store" : "stores"} from {search.adsFound ?? 0} active ads
        </h2>
        {head}
      </div>
      {search.stores.length === 0 ? <p className="text-sm text-muted-foreground">No active ads link to a store for this search. Try another offer or drop the product word.</p> : null}
      <p className="text-xs text-muted-foreground">
        Ad counts are the ads this search found, not the store's total. EU reach and spend show for EU and UK searches (Meta publishes reach only there).
      </p>
      {search.pictureStatus === "running" ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Spinner className="w-4 h-4" /> Comparing each store's ad pictures with the product photo…
        </p>
      ) : search.pictureStatus === "skipped" ? (
        <p className="text-sm text-muted-foreground">The picture comparison didn't run this time, so every store Meta found is shown.</p>
      ) : null}
      <StoreResults
        key={search._id}
        stores={search.stores}
        country={search.country}
        pictures={!!search.productImage && search.pictureStatus !== "skipped"}
      />
      {search.offer ? <FindMore id={search._id} status={search.moreStatus} /> : null}
      {search.offer ? <SameProducts country={search.country} names={topProductNames(search.stores)} /> : null}
    </div>
  );
}

/** "Find more": 150 more ads with the offer's other phrases, added to these results (once per search). */
function FindMore({ id, status }: { id: Id<"offerSearches">; status?: string }) {
  const findMore = useAction(api.offerSearch.findMore);
  const [busy, setBusy] = useState(false);
  if (status === "running") {
    return (
      <p className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
        <Spinner className="w-4 h-4" /> Finding more stores…
      </p>
    );
  }
  if (status === "done") return <p className="text-center text-sm text-muted-foreground">All phrases searched</p>;
  const go = async () => {
    setBusy(true);
    try {
      await findMore({ id });
    } catch (err) {
      toast.error(errorMessage(err, "Couldn't search for more"));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="text-center space-y-1">
      {status === "failed" ? <p className="text-sm text-muted-foreground">The last try didn't finish.</p> : null}
      <Button variant="outline" onClick={() => void go()} disabled={busy}>
        {busy ? <Spinner className="w-4 h-4 mr-1.5" /> : <Search className="w-4 h-4 mr-1.5" />}
        Find more stores (+150 ads)
      </Button>
    </div>
  );
}

/** "Find other sellers of these products": one search for the made-up names of the best stores' main products. */
function SameProducts({ country, names }: { country: string; names: string[] }) {
  const start = useAction(api.offerSearch.start);
  const [, setParams] = useSearchParams();
  const [busy, setBusy] = useState(false);
  if (!names.length) return null;
  const go = async () => {
    setBusy(true);
    try {
      const r = await start({ country, keywords: names });
      setParams({ id: r.id });
      if (r.cached) toast.success("Someone ran this search in the last hours: here are those results.");
    } catch (err) {
      toast.error(errorMessage(err, "The search couldn't start"));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="text-center space-y-1">
      <Button variant="outline" onClick={() => void go()} disabled={busy}>
        {busy ? <Spinner className="w-4 h-4 mr-1.5" /> : <Search className="w-4 h-4 mr-1.5" />}
        Find other sellers of these products
      </Button>
      <p className="text-xs text-muted-foreground">Searches {names.join(", ")} in {OFFER_COUNTRIES[country]?.name ?? country}. Counts as one search.</p>
    </div>
  );
}
