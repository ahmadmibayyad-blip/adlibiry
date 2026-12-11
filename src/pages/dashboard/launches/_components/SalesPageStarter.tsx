import { useState } from "react";
import { useAction, useQuery } from "convex/react";
import { useNavigate } from "react-router-dom";
import { FileText, Home, LayoutTemplate, ListOrdered, Newspaper, Wand2, X } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api.js";
import { PAGE_KINDS, PAGE_KIND_LABELS, type PageKind } from "@/convex/lib/screenPage.ts";
import { PAGE_CATEGORIES, PAGE_TEMPLATES, templateById, type PageCategory } from "@/convex/lib/pageTemplates.ts";
import { Button } from "@/components/ui/button.tsx";
import { Spinner } from "@/components/ui/spinner.tsx";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog.tsx";
import TemplatePreview from "./TemplatePreview.tsx";
import { MAX_PAGE_PRODUCTS } from "@/convex/lib/screenPage.ts";
import PageProducts, { type PickedProduct } from "@/pages/dashboard/page-builder/PageProducts.tsx";
import { errorMessage } from "@/lib/errorMessage.ts";
import { cn } from "@/lib/utils.ts";

// Launch → "Sales page from a link": paste the product, pick a page type (listicle, advertorial, long sales page)
// and the AI writes the whole page around it (convex/screenPagesAi.ts write). The page opens in the Builder,
// where it's previewed, changed in plain words and published to Shopify like a page made from a screenshot.

const ICONS: Record<PageKind, typeof Wand2> = { listicle: ListOrdered, advertorial: Newspaper, sales: FileText, homepage: Home };

export default function SalesPageStarter() {
  const write = useAction(api.screenPagesAi.write);
  const importLink = useAction(api.productImport.importLink);
  const mine = useQuery(api.screenPages.mine, {});
  const navigate = useNavigate();
  const [kind, setKind] = useState<PageKind>("listicle");
  const [templateId, setTemplateId] = useState<string | null>(null);
  const [showTemplates, setShowTemplates] = useState(false);
  // The template being looked at (its layout drawn larger).
  const [looking, setLooking] = useState<string | null>(null);
  const [category, setCategory] = useState<PageCategory | "">("");
  const template = templateById(templateId ?? undefined);
  const lookAt = templateById(looking ?? undefined);
  // Templates with a real example page (written once for a demo product), and the one being looked at.
  const sampleIds = useQuery(api.templateSamples.ids, {});
  const sample = useQuery(api.templateSamples.get, looking ? { templateId: looking } : "skip");
  const [view, setView] = useState<"example" | "layout">("example");
  const shownTemplates = PAGE_TEMPLATES.filter((t) => t.kind === kind && (!category || t.categories.includes(category)));
  const [products, setProducts] = useState<PickedProduct[]>([]);
  // A link typed in the product box but not added with "Add": the button still works with it.
  const [pending, setPending] = useState("");
  const [notes, setNotes] = useState("");
  const [reviews, setReviews] = useState("");
  const [busy, setBusy] = useState(false);
  const left = mine ? Math.max(0, mine.limit - mine.used) : null;

  const start = async () => {
    if (!products.length && !pending.trim()) return;
    setBusy(true);
    try {
      let picked = products;
      const raw = pending.trim();
      if (raw && products.length < MAX_PAGE_PRODUCTS) {
        const read = await importLink({ url: /^https?:\/\//i.test(raw) ? raw : `https://${raw}` });
        if (!picked.some((p) => p.productId === read.productId)) picked = [...picked, read];
        setProducts(picked);
      }
      const r = await write({
        kind,
        productIds: picked.map((p) => p.productId),
        ...(notes.trim() ? { notes: notes.trim() } : {}),
        ...(reviews.trim() ? { reviewsUrl: reviews.trim() } : {}),
        ...(template ? { template: template.id } : {}),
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
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4" role="radiogroup" aria-label="Page type">
        {PAGE_KINDS.map((k) => {
          const Icon = ICONS[k];
          return (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={kind === k}
              onClick={() => {
                setKind(k);
                if (template?.kind !== k) setTemplateId(null);
              }}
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
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" size="sm" variant={showTemplates ? "secondary" : "outline"} onClick={() => setShowTemplates(!showTemplates)} aria-expanded={showTemplates}>
            <LayoutTemplate className="w-4 h-4 mr-1.5" /> {template ? `Template: ${template.name}` : `Start from a template (${PAGE_TEMPLATES.length})`}
          </Button>
          {template ? (
            <button type="button" onClick={() => setTemplateId(null)} className="text-xs text-muted-foreground hover:text-foreground inline-flex items-center gap-1">
              <X className="w-3.5 h-3.5" /> No template
            </button>
          ) : null}
        </div>
        {showTemplates ? (
          <div className="rounded-lg border border-border p-3 space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-muted-foreground">{PAGE_KIND_LABELS[kind].label} templates</span>
              <select aria-label="Category" value={category} onChange={(e) => setCategory(e.target.value as PageCategory | "")} className="rounded-md border border-input bg-background px-2 py-1 text-sm">
                <option value="">All categories</option>
                {PAGE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <span className="text-xs text-muted-foreground">Pick a page type above to see its templates.</span>
            </div>
            {shownTemplates.length ? (
              <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {shownTemplates.map((t) => (
                  <li key={t.id}>
                    <div className={cn("h-full rounded-lg border overflow-hidden transition flex flex-col", templateId === t.id ? "border-primary bg-primary/10" : "border-border hover:border-primary/60")}>
                      <button
                        type="button"
                        onClick={() => setLooking(t.id)}
                        aria-label={`See how ${t.name} looks`}
                        className="block w-full h-40 overflow-hidden border-b border-border bg-muted/40 relative text-left"
                      >
                        <div className="origin-top-left pointer-events-none" style={{ transform: "scale(0.9)", width: 300 }}>
                          <TemplatePreview template={t} label={false} />
                        </div>
                        <span className="absolute bottom-1.5 right-1.5 rounded bg-background/90 px-1.5 py-0.5 text-[10px] font-medium">{sampleIds?.includes(t.id) ? "See a real example" : "See the layout"}</span>
                      </button>
                      <button
                        type="button"
                        aria-pressed={templateId === t.id}
                        onClick={() => {
                          setTemplateId(t.id);
                          setShowTemplates(false);
                        }}
                        className="w-full flex-1 text-left p-3"
                      >
                        <span className="block text-sm font-medium">{t.name}</span>
                        <span className="block text-[11px] text-muted-foreground">{t.categories.join(" · ")}</span>
                        <span className="block text-xs text-muted-foreground mt-1">{t.description}</span>
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">No {PAGE_KIND_LABELS[kind].label.toLowerCase()} templates for that category.</p>
            )}
          </div>
        ) : null}
        {template && !showTemplates ? (
          <details className="text-xs text-muted-foreground">
            <summary className="cursor-pointer">On this page ({template.sections.length} sections)</summary>
            <ol className="list-decimal pl-5 mt-1 space-y-0.5">
              {template.sections.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ol>
          </details>
        ) : null}
      </div>
      <PageProducts
        value={products}
        onChange={setProducts}
        onPending={setPending}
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
        <Button type="button" onClick={() => void start()} disabled={(!products.length && !pending.trim()) || busy || left === 0}>
          {busy ? <Spinner className="w-4 h-4 mr-2" /> : <Wand2 className="w-4 h-4 mr-2" />}
          Write the {PAGE_KIND_LABELS[kind].label.toLowerCase()}
        </Button>
        {left !== null ? <span className="text-xs text-muted-foreground">{left} pages or changes left today</span> : null}
      </div>
      <Dialog open={!!lookAt} onOpenChange={(open) => !open && setLooking(null)}>
        <DialogContent className={cn("max-h-[92vh] overflow-y-auto", sample ? "sm:max-w-4xl" : "max-w-md")}>
          <DialogHeader>
            <DialogTitle>{lookAt?.name}</DialogTitle>
            <DialogDescription>
              {sample
                ? "A real example, written for a made-up demo product. Your page is written for your product, with its own text and photos."
                : "The layout and colours of this template, section by section. A sketch: the AI writes the real text and chooses the photos for your product."}
            </DialogDescription>
          </DialogHeader>
          {lookAt ? (
            <div className="space-y-3">
              {sample ? (
                <div className="flex gap-2" role="group" aria-label="What to look at">
                  {(["example", "layout"] as const).map((v) => (
                    <Button key={v} type="button" size="sm" variant={view === v ? "secondary" : "outline"} aria-pressed={view === v} onClick={() => setView(v)}>
                      {v === "example" ? "Real example" : "Layout"}
                    </Button>
                  ))}
                </div>
              ) : null}
              {sample && view === "example" ? (
                <>
                  <iframe title={`Example of the ${lookAt.name} template`} sandbox="allow-scripts" srcDoc={sample.html} className="w-full h-[65vh] rounded-lg border border-border bg-white" />
                  {sample.credits.length ? <p className="text-[11px] text-muted-foreground">Photos from Pexels.</p> : null}
                </>
              ) : (
                <div className="flex justify-center rounded-lg border border-border overflow-hidden">
                  <TemplatePreview template={lookAt} />
                </div>
              )}
              <ol className="list-decimal pl-5 text-xs text-muted-foreground space-y-0.5">
                {lookAt.sections.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ol>
              <p className="text-xs text-muted-foreground">Look: {lookAt.look}</p>
              <Button
                type="button"
                className="w-full"
                onClick={() => {
                  setTemplateId(lookAt.id);
                  setShowTemplates(false);
                  setLooking(null);
                }}
              >
                Use this template
              </Button>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </section>
  );
}
