import { useEffect, useState } from "react";
import { useAction, useQuery } from "convex/react";
import { Link, useSearchParams } from "react-router-dom";
import { CopyCheck, Link2, Rocket } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api.js";
import type { Id } from "@/convex/_generated/dataModel.d.ts";
import ConnectShopify from "@/components/ConnectShopify.tsx";
import { Button } from "@/components/ui/button.tsx";
import { Input } from "@/components/ui/input.tsx";
import { Spinner } from "@/components/ui/spinner.tsx";
import LaunchDialog from "@/pages/dashboard/products/_components/LaunchDialog.tsx";
import { errorMessage } from "@/lib/errorMessage.ts";
import { cn } from "@/lib/utils.ts";
import { MAX_STORE_PRODUCTS } from "@/convex/lib/launchQuota.ts";
import { parseProductLinks } from "@/lib/launchExtras.ts";

// The two ways to start a launch from a link, shared by the Launch page and Page Builder's tabs:
// "Launch from a link" (one product page in the user's Shopify store) and "Mirror a page" (Full store built like another store).
// `show` picks one form for a tab; "both" is the Launch page (side by side from md up, a switch on phones).

// The page a Store Inspector "Mirror" link asked for, kept for this tab until it can be used.
const MIRROR_KEY = "adspy.launch.mirror";
function savedMirror() {
  try {
    return sessionStorage.getItem(MIRROR_KEY) ?? "";
  } catch {
    return "";
  }
}
function saveMirror(url: string | null) {
  try {
    if (url) sessionStorage.setItem(MIRROR_KEY, url);
    else sessionStorage.removeItem(MIRROR_KEY);
  } catch {
    /* storage blocked */
  }
}
const hostOf = (url: string) => url.replace(/^https?:\/\/(www\.)?/, "").split(/[/?]/)[0];

/** "Reading the product… 12s": AliExpress can take up to a minute, so show that time is passing. */
function Elapsed() {
  const [s, setS] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setS((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, []);
  return s >= 3 ? <span className="tabular-nums"> {s}s</span> : null;
}

export default function LaunchStarter({ show = "both" }: { show?: "both" | "link" | "mirror" }) {
  const quota = useQuery(api.launch.myQuota, {});
  const [params, setParams] = useSearchParams();
  const importLink = useAction(api.productImport.importLink);
  const [link, setLink] = useState("");
  const [linkReviews, setLinkReviews] = useState("");
  const [reading, setReading] = useState(false);
  const [fromLink, setFromLink] = useState<{ _id: Id<"importedProducts">; imageUrl: string } | null>(null);
  // The page the launch mirrors (Mirror a page; Store Inspector links here with ?mirror=<product page>).
  const [mirror, setMirror] = useState("");
  const [mirrorPage, setMirrorPage] = useState(() => params.get("mirror") ?? savedMirror());
  const [mirrorProduct, setMirrorProduct] = useState("");
  const [mirrorReviews, setMirrorReviews] = useState("");
  // More products for the store (up to 9), added as product pages next to the store's own product.
  const [moreLinks, setMoreLinks] = useState("");
  const [extras, setExtras] = useState<{ _id: Id<"importedProducts">; imageUrl: string }[]>([]);
  const moreList = parseProductLinks(moreLinks, MAX_STORE_PRODUCTS - 1);
  const [reviews, setReviews] = useState("");
  const [mirroring, setMirroring] = useState(false);
  // On phones one form shows at a time; from md up both sit side by side.
  const [tool, setTool] = useState<"link" | "mirror">(() => (params.get("mirror") || savedMirror() ? "mirror" : "link"));
  useEffect(() => {
    if (!params.has("mirror")) return;
    saveMirror(params.get("mirror"));
    params.delete("mirror");
    setParams(params, { replace: true });
  }, [params, setParams]);
  // Without a store or the plan the forms don't show: the page to mirror waits (and survives Shopify's OAuth round trip).
  const canLaunch = !!quota?.store && !!quota.allowed;
  const mirrorWaiting = show !== "link" && !!quota && !canLaunch && !!mirrorPage.trim();
  useEffect(() => {
    if (canLaunch) saveMirror(null);
  }, [canLaunch]);
  const only = show !== "both";
  return (
    <>
      {mirrorWaiting && quota && (
        <div role="status" className="mb-6 rounded-xl border border-primary/30 bg-primary/5 p-4 max-w-md space-y-3">
          <p className="text-sm flex gap-2">
            <CopyCheck className="w-4 h-4 text-primary shrink-0 mt-0.5" />
            <span>
              You were mirroring <strong className="break-all">{hostOf(mirrorPage)}</strong>:{" "}
              {!quota.allowed
                ? quota.store
                  ? "upgrade to Pro to continue."
                  : "connect your Shopify store and upgrade to Pro to continue."
                : "connect your Shopify store to continue."}{" "}
              We keep the page, so it's filled in when you're back.
            </span>
          </p>
          {!quota.store && <ConnectShopify />}
          <div className="flex items-center gap-2 flex-wrap">
            {!quota.allowed && (
              <Button asChild size="sm">
                <Link to="/#pricing">See plans</Link>
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                setMirrorPage("");
                saveMirror(null);
              }}
            >
              Forget this page
            </Button>
          </div>
        </div>
      )}
      {canLaunch && (
        <section aria-label="Start a launch" className="mb-8">
          <div className={cn("md:hidden mb-3 grid grid-cols-2 rounded-lg border border-border p-1 text-sm", only && "hidden")} role="group" aria-label="How to launch">
            {(
              [
                ["link", "From a link", Link2],
                ["mirror", "Mirror a page", CopyCheck],
              ] as const
            ).map(([key, label, Icon]) => (
              <button
                key={key}
                type="button"
                aria-pressed={tool === key}
                onClick={() => setTool(key)}
                className={cn("h-10 rounded-md inline-flex items-center justify-center gap-1.5", tool === key ? "bg-primary/10 text-primary font-medium" : "text-muted-foreground")}
              >
                <Icon className="w-4 h-4" /> {label}
              </button>
            ))}
          </div>
          <div className={cn("grid gap-4", !only && "md:grid-cols-2")}>
            <form
              className={cn("rounded-xl border border-border bg-card p-4 space-y-2", only ? show !== "link" && "hidden" : tool !== "link" && "hidden md:block")}
              onSubmit={async (e) => {
                e.preventDefault();
                if (!link.trim()) return;
                setReading(true);
                try {
                  const r = await importLink({ url: link.trim() });
                  setMirror("");
                  setReviews(linkReviews.trim());
                  setFromLink({ _id: r.productId, imageUrl: r.imageUrl });
                  setLink("");
                  setLinkReviews("");
                } catch (err) {
                  toast.error(errorMessage(err, "Couldn't read that link"));
                } finally {
                  setReading(false);
                }
              }}
            >
              <label htmlFor="launch-link" className="text-sm font-semibold flex items-center gap-1.5">
                <Link2 className="w-4 h-4 text-primary" /> Launch from a link
              </label>
              <Input id="launch-link" type="url" value={link} onChange={(e) => setLink(e.target.value)} placeholder="AliExpress, Shopify store or other product page link" />
              <label htmlFor="link-reviews" className="block text-xs font-medium pt-1">
                Supplier reviews <span className="font-normal text-muted-foreground">(optional: AliExpress links, one per line, up to 3)</span>
              </label>
              <textarea
                id="link-reviews"
                value={linkReviews}
                onChange={(e) => setLinkReviews(e.target.value)}
                rows={2}
                placeholder="https://aliexpress.com/item/…"
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              />
              {linkReviews.split(/\s+/).some((x) => x && !/aliexpress\./i.test(x)) ? (
                <p className="text-xs text-warn">Only AliExpress links work: another store's reviews are about its own shop, so they can't be shown as yours.</p>
              ) : null}
              <Button type="submit" className="w-full h-10" disabled={reading || !link.trim()}>
                {reading ? <Spinner className="w-4 h-4 mr-2" /> : <Rocket className="w-4 h-4 mr-2" />}
                {reading ? (
                  <>
                    Reading the product…
                    <Elapsed />
                  </>
                ) : (
                  "Read product"
                )}
              </Button>
              <p className="text-xs text-muted-foreground">
                Any product you found yourself: we read its title, photos and price, and you launch it like a winning product. AliExpress links can take up to a minute.
              </p>
            </form>
            {/* Mirror a page: our store built like a page that sells, for the user's own product (or that page's). */}
            <form
              className={cn("rounded-xl border border-primary/30 bg-primary/5 p-4 space-y-2", only ? show !== "mirror" && "hidden" : tool !== "mirror" && "hidden md:block")}
              onSubmit={async (e) => {
                e.preventDefault();
                if (!mirrorPage.trim()) return;
                setMirroring(true);
                try {
                  const r = await importLink({ url: (mirrorProduct.trim() || mirrorPage).trim() });
                  // The extra products are read too (together), a link that can't be read is skipped.
                  const more = await Promise.allSettled(moreList.map((url) => importLink({ url })));
                  const read = more.flatMap((m) => (m.status === "fulfilled" ? [{ _id: m.value.productId, imageUrl: m.value.imageUrl }] : []));
                  if (read.length < moreList.length) toast.error(`${moreList.length - read.length} of the extra product links couldn't be read, so they're left out.`);
                  setExtras(read);
                  setMirror(mirrorPage.trim());
                  setReviews(mirrorReviews.trim());
                  setFromLink({ _id: r.productId, imageUrl: r.imageUrl });
                  setMirrorPage("");
                  setMirrorProduct("");
                  setMirrorReviews("");
                  setMoreLinks("");
                } catch (err) {
                  toast.error(errorMessage(err, "Couldn't read that link"));
                } finally {
                  setMirroring(false);
                }
              }}
            >
              <h2 className="text-sm font-semibold flex items-center gap-1.5">
                <CopyCheck className="w-4 h-4 text-primary" /> Mirror a page
              </h2>
              <label htmlFor="mirror-page" className="block text-xs font-medium">
                Store to copy <span className="font-normal text-muted-foreground">(its home page or a product page)</span>
              </label>
              <Input id="mirror-page" type="url" value={mirrorPage} onChange={(e) => setMirrorPage(e.target.value)} placeholder="https://store.com" />
              <label htmlFor="mirror-product" className="block text-xs font-medium pt-1">
                Your product <span className="font-normal text-muted-foreground">(optional: AliExpress or store link)</span>
              </label>
              <Input id="mirror-product" type="url" value={mirrorProduct} onChange={(e) => setMirrorProduct(e.target.value)} placeholder="Empty: launch the product on that page" />
              <label htmlFor="mirror-more" className="block text-xs font-medium pt-1">
                More products <span className="font-normal text-muted-foreground">(optional: up to {MAX_STORE_PRODUCTS - 1} more links, one per line)</span>
              </label>
              <textarea
                id="mirror-more"
                value={moreLinks}
                onChange={(e) => setMoreLinks(e.target.value)}
                rows={3}
                placeholder={"https://aliexpress.com/item/…\nhttps://store.com/products/…"}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              />
              {moreLinks.trim() ? (
                <p className="text-xs text-muted-foreground">
                  {moreList.length} {moreList.length === 1 ? "product" : "products"} + the store's own = {moreList.length + 1} of {MAX_STORE_PRODUCTS}. Each uses one of your Pro product launches.
                </p>
              ) : null}
              <label htmlFor="mirror-reviews" className="block text-xs font-medium pt-1">
                Supplier reviews <span className="font-normal text-muted-foreground">(optional: AliExpress links, one per line, up to 3)</span>
              </label>
              <textarea
                id="mirror-reviews"
                value={mirrorReviews}
                onChange={(e) => setMirrorReviews(e.target.value)}
                rows={2}
                placeholder="https://aliexpress.com/item/…"
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              />
              {mirrorReviews.split(/\s+/).some((x) => x && !/aliexpress\./i.test(x)) ? (
                <p className="text-xs text-warn">Only AliExpress links work: another store's reviews are about its own shop, so they can't be shown as yours.</p>
              ) : null}
              <Button type="submit" className="w-full h-10" disabled={mirroring || !mirrorPage.trim()}>
                {mirroring ? <Spinner className="w-4 h-4 mr-2" /> : <CopyCheck className="w-4 h-4 mr-2" />}
                {mirroring ? (
                  <>
                    Reading the product…
                    <Elapsed />
                  </>
                ) : (
                  "Mirror this page"
                )}
              </Button>
              <p className="text-xs text-muted-foreground">
                A store built like that one: its home page layout, colors and fonts, and its product page's sections, bundle deals and buy-box extras. Text and
                photos are made for your product.
              </p>
            </form>
          </div>
        </section>
      )}
      {fromLink ? (
        <LaunchDialog
          key={fromLink._id}
          product={fromLink}
          startOpen
          mirrorUrl={mirror || undefined}
          reviewsUrl={reviews || undefined}
          extras={extras.length ? extras : undefined}
          onClose={() => {
            setFromLink(null);
            setMirror("");
            setReviews("");
            setExtras([]);
          }}
        />
      ) : null}
      {quota && !quota.store && !mirrorWaiting && (
        <div className="mb-6 rounded-xl border border-dashed border-primary/20 bg-primary/10 p-4 max-w-sm space-y-3">
          <p className="text-sm">Connect your Shopify store to launch winning products as ready-made product pages.</p>
          <ConnectShopify />
        </div>
      )}
    </>
  );
}
