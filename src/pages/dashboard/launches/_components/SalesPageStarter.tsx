import { useState } from "react";
import { useAction, useQuery } from "convex/react";
import { useNavigate } from "react-router-dom";
import { FileText, ListOrdered, Newspaper, Wand2 } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api.js";
import { PAGE_KINDS, PAGE_KIND_LABELS, type PageKind } from "@/convex/lib/screenPage.ts";
import { Button } from "@/components/ui/button.tsx";
import { Spinner } from "@/components/ui/spinner.tsx";
import PageProducts, { type PickedProduct } from "@/pages/dashboard/page-builder/PageProducts.tsx";
import { errorMessage } from "@/lib/errorMessage.ts";
import { cn } from "@/lib/utils.ts";

// Launch → "Sales page from a link": paste the product, pick a page type (listicle, advertorial, long sales page)
// and the AI writes the whole page around it (convex/screenPagesAi.ts write). The page opens in the Builder,
// where it's previewed, changed in plain words and published to Shopify like a page made from a screenshot.

const ICONS: Record<PageKind, typeof Wand2> = { listicle: ListOrdered, advertorial: Newspaper, sales: FileText };

export default function SalesPageStarter() {
  const write = useAction(api.screenPagesAi.write);
  const mine = useQuery(api.screenPages.mine, {});
  const navigate = useNavigate();
  const [kind, setKind] = useState<PageKind>("listicle");
  const [products, setProducts] = useState<PickedProduct[]>([]);
  const [notes, setNotes] = useState("");
  const [reviews, setReviews] = useState("");
  const [busy, setBusy] = useState(false);
  const left = mine ? Math.max(0, mine.limit - mine.used) : null;

  const start = async () => {
    if (!products.length) return;
    setBusy(true);
    try {
      const r = await write({
        kind,
        productIds: products.map((p) => p.productId),
        ...(notes.trim() ? { notes: notes.trim() } : {}),
        ...(reviews.trim() ? { reviewsUrl: reviews.trim() } : {}),
      });
      toast.success(`Writing your ${PAGE_KIND_LABELS[kind].label.toLowerCase()}… It opens in the Builder.`);
      navigate(`/dashboard/page-builder?id=${r.id}`);
    } catch (e) {
      toast.error(errorMessage(e, "The page couldn't be started"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="sales-page" className="rounded-xl border border-border bg-card p-4 space-y-3 mb-6">
      <div>
        <h2 id="sales-page" className="font-semibold flex items-center gap-2">
          <Wand2 className="w-4 h-4 text-primary" /> Sales page from a link
        </h2>
        <p className="text-xs text-muted-foreground mt-1">
          Paste a product link and the AI writes a whole page around it, for your ads to send people to. Change it in your own words, then publish it to your Shopify store.
        </p>
      </div>
      <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Page type">
        {PAGE_KINDS.map((k) => {
          const Icon = ICONS[k];
          return (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={kind === k}
              onClick={() => setKind(k)}
              className={cn(
                "rounded-lg border p-3 text-left transition",
                kind === k ? "border-primary bg-primary/10" : "border-border hover:border-primary/60",
              )}
            >
              <span className="flex items-center gap-1.5 text-sm font-medium">
                <Icon className="w-4 h-4 text-primary" /> {PAGE_KIND_LABELS[k].label}
              </span>
              <span className="block text-xs text-muted-foreground mt-1">{PAGE_KIND_LABELS[k].text}</span>
            </button>
          );
        })}
      </div>
      <PageProducts
        value={products}
        onChange={setProducts}
        label="Product"
        optional={false}
        hint="AliExpress, your store or any store. The first product is the one the page sells; add more for a page that compares or bundles them. AliExpress links can take up to a minute."
      />
      <label htmlFor="sales-page-reviews" className="block text-sm font-medium">
        Reviews <span className="font-normal text-muted-foreground">(optional: AliExpress, Amazon or any store's product links, one per line, up to 3)</span>
      </label>
      <textarea
        id="sales-page-reviews"
        name="sales-page-reviews"
        autoComplete="off"
        value={reviews}
        onChange={(e) => setReviews(e.target.value)}
        rows={2}
        placeholder="https://aliexpress.com/item/… or https://amazon.de/dp/…"
        className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
      />
      <p className="text-xs text-muted-foreground -mt-1">
        The page quotes their real reviews word for word, each with where its buyer bought it (“Buyer on Amazon”). Without links it shows no reviews.
      </p>
      <textarea
        name="sales-page-notes"
        aria-label="Notes for the AI (optional)"
        autoComplete="off"
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        maxLength={1000}
        rows={2}
        placeholder="Notes for the AI, optional: e.g. write it in Danish, for women 40+, brand name Nordstøt, offer: buy 2 get 1 free"
        className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
      />
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" onClick={() => void start()} disabled={!products.length || busy || left === 0}>
          {busy ? <Spinner className="w-4 h-4 mr-2" /> : <Wand2 className="w-4 h-4 mr-2" />}
          Write the {PAGE_KIND_LABELS[kind].label.toLowerCase()}
        </Button>
        {left !== null ? <span className="text-xs text-muted-foreground">{left} pages or changes left today</span> : null}
      </div>
    </section>
  );
}
