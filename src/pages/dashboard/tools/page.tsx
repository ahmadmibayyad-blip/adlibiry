import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useAction, useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { BarChart3, Download, Flag, Gift, ImagePlus, Layers, Plus, RefreshCw, ShoppingCart, Trash2, TrendingUp, X } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api.js";
import type { Id } from "@/convex/_generated/dataModel.d.ts";
import { BANNER_PRESETS, IMAGE_RATIOS, IMAGE_STYLES, MAX_LAB_PHOTOS, MAX_UPSELLS, type Banner, type Bundles, type CartSettings, type Gift as GiftSettings, type ImageStyle, type Upsell } from "@/convex/lib/storeTools.ts";
import { Button } from "@/components/ui/button.tsx";
import { Input } from "@/components/ui/input.tsx";
import { Spinner } from "@/components/ui/spinner.tsx";
import PageProducts, { type PickedProduct } from "@/pages/dashboard/page-builder/PageProducts.tsx";
import { errorMessage } from "@/lib/errorMessage.ts";
import { cn } from "@/lib/utils.ts";

// Store tools (convex/storeTools.ts, imageLab.ts), like Sternify's modules: Image Lab, Bundles, Upsells, Cart drawer,
// Gifts, Banners and Analytics for a store on our AdSpy theme. Settings are written into the chosen theme; Bundles and
// Gifts also make the Shopify discounts that make their prices real at checkout.

type State = FunctionReturnType<typeof api.storeTools.load>;
type Tab = "image-lab" | "bundles" | "upsells" | "cart" | "gifts" | "banners" | "analytics";
const TABS: { id: Tab; label: string; icon: typeof Gift; store: boolean }[] = [
  { id: "image-lab", label: "Image Lab", icon: ImagePlus, store: false },
  { id: "bundles", label: "Bundles", icon: Layers, store: true },
  { id: "upsells", label: "Upsells", icon: TrendingUp, store: true },
  { id: "cart", label: "Cart drawer", icon: ShoppingCart, store: true },
  { id: "gifts", label: "Gifts", icon: Gift, store: true },
  { id: "banners", label: "Banners", icon: Flag, store: true },
  { id: "analytics", label: "Analytics", icon: BarChart3, store: true },
];

const field = "w-full rounded-md border border-input bg-background px-3 py-2 text-sm";
const Label = ({ children, htmlFor }: { children: React.ReactNode; htmlFor?: string }) => (
  <label htmlFor={htmlFor} className="block text-sm font-medium mb-1">
    {children}
  </label>
);
function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <label className="flex items-start gap-2 text-sm">
      <input type="checkbox" className="mt-1" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>
        {label}
        {hint ? <span className="block text-xs text-muted-foreground">{hint}</span> : null}
      </span>
    </label>
  );
}
function SaveBar({ busy, onSave, note }: { busy: boolean; onSave: () => void; note?: string }) {
  return (
    <div className="flex flex-wrap items-center gap-3 pt-2">
      <Button type="button" onClick={onSave} disabled={busy}>
        {busy ? <Spinner className="w-4 h-4 mr-2" /> : null} Save to my store
      </Button>
      {note ? <span className="text-xs text-muted-foreground">{note}</span> : null}
    </div>
  );
}

export default function ToolsPage() {
  const [params, setParams] = useSearchParams();
  const asked = params.get("tab") as Tab | null;
  const tab: Tab = TABS.some((t) => t.id === asked) ? asked! : "image-lab";
  const current = TABS.find((t) => t.id === tab)!;
  return (
    <div className="max-w-6xl mx-auto px-4 py-6 space-y-4">
      <div>
        <h1 className="text-2xl font-bold">Store tools</h1>
        <p className="text-sm text-muted-foreground mt-1">Photos, offers and banners for your Shopify store, saved straight into its AdSpy theme.</p>
      </div>
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Tools">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setParams(t.id === "image-lab" ? {} : { tab: t.id })}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 min-h-10 sm:min-h-0 text-sm transition",
              tab === t.id ? "border-primary bg-primary/10 text-foreground font-medium" : "border-border text-muted-foreground hover:text-foreground",
            )}
          >
            <t.icon className="w-4 h-4" /> {t.label}
          </button>
        ))}
      </div>
      {current.store ? <StoreTab tab={tab} /> : <ImageLab />}
    </div>
  );
}

/** The store modules: pick the theme, load its settings, show the tab's form. */
function StoreTab({ tab }: { tab: Tab }) {
  const listThemes = useAction(api.storeTools.themes);
  const loadState = useAction(api.storeTools.load);
  const [themes, setThemes] = useState<{ id: string; name: string; live: boolean }[] | null>(null);
  const [themeId, setThemeId] = useState("");
  const [state, setState] = useState<State | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    listThemes({})
      .then((r) => {
        setThemes(r.themes);
        if (r.themes[0]) setThemeId(r.themes[0].id);
      })
      .catch((e) => setProblem(errorMessage(e, "Couldn't read your store")));
  }, [listThemes]);

  // The theme's settings, read again after each save (version).
  useEffect(() => {
    if (!themeId) return;
    let alive = true;
    loadState({ themeId })
      .then((r) => {
        if (!alive) return;
        setState(r);
        setProblem(null);
      })
      .catch((e) => alive && setProblem(errorMessage(e, "Couldn't read the theme")));
    return () => {
      alive = false;
    };
  }, [themeId, version, loadState]);
  const reload = useCallback(async () => setVersion((n) => n + 1), []);
  const loading = !!state && state.theme.id !== themeId;

  if (problem) {
    return (
      <div className="rounded-xl border border-border bg-card p-4 space-y-2 text-sm">
        <p className="text-destructive">{problem}</p>
        {/Connect|Reconnect/.test(problem) ? (
          <Link to="/dashboard/settings" className="text-primary hover:underline">
            Go to Settings → Shopify
          </Link>
        ) : null}
      </div>
    );
  }
  if (themes && !themes.length) {
    return (
      <div className="rounded-xl border border-border bg-card p-4 text-sm space-y-2">
        <p>Store tools work with the AdSpy theme, and your store doesn't have it yet.</p>
        <Link to="/dashboard/launch" className="text-primary hover:underline">
          Launch a Full store to install it
        </Link>
      </div>
    );
  }
  return (
    <div className="space-y-4">
      {themes && themes.length > 1 ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">Theme:</span>
          <select aria-label="Theme" value={themeId} onChange={(e) => setThemeId(e.target.value)} className="rounded-md border border-input bg-background px-2 py-1.5 text-sm">
            {themes.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
                {t.live ? " (live)" : ""}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      {!state || loading ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Spinner className="w-4 h-4" /> Reading your store…
        </p>
      ) : (
        <div className="rounded-xl border border-border bg-card p-4 space-y-4">
          {!state.theme.live ? <p className="text-xs text-warn">This theme isn't live yet: shoppers see the changes once you publish it in Shopify.</p> : null}
          {tab === "bundles" ? <BundlesForm key={themeId} state={state} themeId={themeId} onSaved={reload} /> : null}
          {tab === "upsells" ? <UpsellsForm key={themeId} state={state} themeId={themeId} onSaved={reload} /> : null}
          {tab === "cart" ? <CartForm key={themeId} state={state} themeId={themeId} onSaved={reload} /> : null}
          {tab === "gifts" ? <GiftForm key={themeId} state={state} themeId={themeId} onSaved={reload} /> : null}
          {tab === "banners" ? <BannerForm key={themeId} state={state} themeId={themeId} onSaved={reload} /> : null}
          {tab === "analytics" ? <Analytics /> : null}
        </div>
      )}
    </div>
  );
}

type FormProps = { state: State; themeId: string; onSaved: () => Promise<void> };
type Module = "banner" | "cart" | "bundles" | "upsells" | "gift";
function useSave(themeId: string, onSaved: () => Promise<void>) {
  const save = useAction(api.storeTools.save);
  const [busy, setBusy] = useState(false);
  const run = async (module: Module, value: unknown) => {
    setBusy(true);
    try {
      const r = await save({ themeId, module, value });
      toast.success(r.message);
      await onSaved();
    } catch (e) {
      toast.error(errorMessage(e, "Couldn't save to your store"));
    } finally {
      setBusy(false);
    }
  };
  return { busy, run };
}

function ProductSelect({ products, value, onChange, label, exclude }: { products: State["products"]; value: string; onChange: (handle: string) => void; label: string; exclude?: string[] }) {
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className={field}>
      <option value="">Choose a product…</option>
      {products
        .filter((p) => p.handle === value || !exclude?.includes(p.handle))
        .map((p) => (
          <option key={p.id} value={p.handle}>
            {p.title}
            {p.active ? "" : " (draft)"}
          </option>
        ))}
    </select>
  );
}

function BundlesForm({ state, themeId, onSaved }: FormProps) {
  const start: Bundles = state.bundles.tiers.length
    ? state.bundles
    : { enabled: true, heading: "", tiers: [{ qty: 1, off: 0, title: "", subtitle: "", badge: "" }, { qty: 2, off: 15, title: "", subtitle: "", badge: "Most popular" }, { qty: 3, off: 25, title: "", subtitle: "", badge: "Best value" }] };
  const [b, setB] = useState<Bundles>(start);
  const { busy, run } = useSave(themeId, onSaved);
  const setTier = (i: number, patch: Partial<Bundles["tiers"][number]>) => setB({ ...b, tiers: b.tiers.map((t, j) => (j === i ? { ...t, ...patch } : t)) });
  return (
    <div className="space-y-3">
      <h2 className="font-semibold">Quantity breaks</h2>
      <p className="text-xs text-muted-foreground">
        Buy more, pay less: up to three deals as cards above the buy button. Saving makes an automatic discount in Shopify for each deal, so the checkout charges what the card says
        (any products in the cart count toward the deal).
      </p>
      <Toggle checked={b.enabled} onChange={(enabled) => setB({ ...b, enabled })} label="Show bundle deals on the product page" />
      <div>
        <Label htmlFor="bundle-heading">Heading (optional)</Label>
        <Input id="bundle-heading" value={b.heading} onChange={(e) => setB({ ...b, heading: e.target.value })} placeholder="Buy more, save more" maxLength={80} />
      </div>
      <div className="grid gap-3 md:grid-cols-3">
        {b.tiers.map((t, i) => (
          <div key={i} className="rounded-lg border border-border p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium">Deal {i + 1}</span>
              {b.tiers.length > 2 ? (
                <button type="button" aria-label={`Remove deal ${i + 1}`} onClick={() => setB({ ...b, tiers: b.tiers.filter((_, j) => j !== i) })} className="text-muted-foreground hover:text-foreground">
                  <X className="w-4 h-4" />
                </button>
              ) : null}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className="text-xs">
                Items
                <Input type="number" min={1} max={10} value={t.qty} onChange={(e) => setTier(i, { qty: Number(e.target.value) })} />
              </label>
              <label className="text-xs">
                % off
                <Input type="number" min={0} max={70} value={t.off} onChange={(e) => setTier(i, { off: Number(e.target.value) })} />
              </label>
            </div>
            <Input aria-label={`Deal ${i + 1} title`} value={t.title} onChange={(e) => setTier(i, { title: e.target.value })} placeholder="Title, e.g. 2 pack" maxLength={60} />
            <Input aria-label={`Deal ${i + 1} subtitle`} value={t.subtitle} onChange={(e) => setTier(i, { subtitle: e.target.value })} placeholder="Subtitle: [unit] = price each" maxLength={80} />
            <Input aria-label={`Deal ${i + 1} badge`} value={t.badge} onChange={(e) => setTier(i, { badge: e.target.value })} placeholder="Badge, e.g. Most popular" maxLength={30} />
          </div>
        ))}
      </div>
      {b.tiers.length < 3 ? (
        <Button type="button" size="sm" variant="outline" onClick={() => setB({ ...b, tiers: [...b.tiers, { qty: b.tiers.length + 1, off: 10, title: "", subtitle: "", badge: "" }] })}>
          <Plus className="w-4 h-4 mr-1.5" /> Add a deal
        </Button>
      ) : null}
      <SaveBar busy={busy} onSave={() => void run("bundles", b)} note="Check your margin: the discount comes off every item in the deal." />
    </div>
  );
}

function UpsellsForm({ state, themeId, onSaved }: FormProps) {
  const [list, setList] = useState<Upsell[]>(state.upsells.length ? state.upsells : [{ productHandle: "", label: "" }]);
  const { busy, run } = useSave(themeId, onSaved);
  const set = (i: number, patch: Partial<Upsell>) => setList(list.map((u, j) => (j === i ? { ...u, ...patch } : u)));
  return (
    <div className="space-y-3">
      <h2 className="font-semibold">Add-ons under the buy button</h2>
      <p className="text-xs text-muted-foreground">
        Up to {MAX_UPSELLS} other products from your store, each with an Add button, at their own price. The cart drawer's “You may also like” is under Cart drawer.
      </p>
      {list.map((u, i) => (
        <div key={i} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto] items-center">
          <ProductSelect products={state.products} value={u.productHandle} onChange={(productHandle) => set(i, { productHandle })} label={`Add-on ${i + 1}`} exclude={list.map((x) => x.productHandle)} />
          <Input aria-label={`Add-on ${i + 1} label`} value={u.label} onChange={(e) => set(i, { label: e.target.value })} placeholder="Label (optional), e.g. Add the travel case" maxLength={80} />
          <Button type="button" size="sm" variant="ghost" aria-label={`Remove add-on ${i + 1}`} onClick={() => setList(list.filter((_, j) => j !== i))}>
            <Trash2 className="w-4 h-4" />
          </Button>
        </div>
      ))}
      {list.length < MAX_UPSELLS ? (
        <Button type="button" size="sm" variant="outline" onClick={() => setList([...list, { productHandle: "", label: "" }])}>
          <Plus className="w-4 h-4 mr-1.5" /> Add an add-on
        </Button>
      ) : null}
      <SaveBar busy={busy} onSave={() => void run("upsells", list.filter((u) => u.productHandle))} />
    </div>
  );
}

function CartForm({ state, themeId, onSaved }: FormProps) {
  const [c, setC] = useState<CartSettings>(state.cart);
  const { busy, run } = useSave(themeId, onSaved);
  return (
    <div className="space-y-3">
      <h2 className="font-semibold">Cart drawer</h2>
      <Toggle checked={c.drawer} onChange={(drawer) => setC({ ...c, drawer })} label="Open a cart drawer when something is added (instead of the cart page)" />
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <Label htmlFor="cart-free">Free shipping from ({state.currency || "store currency"}; 0 hides the progress bar)</Label>
          <Input id="cart-free" type="number" min={0} value={c.freeShippingFrom} onChange={(e) => setC({ ...c, freeShippingFrom: Number(e.target.value) })} />
          <p className="text-xs text-muted-foreground mt-1">Only the progress bar: set the free shipping rate itself in Shopify → Settings → Shipping.</p>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <Label htmlFor="cart-dmin">Delivery from (days)</Label>
            <Input id="cart-dmin" type="number" min={0} max={60} value={c.deliveryMin} onChange={(e) => setC({ ...c, deliveryMin: Number(e.target.value) })} />
          </div>
          <div>
            <Label htmlFor="cart-dmax">to (days; 0 hides)</Label>
            <Input id="cart-dmax" type="number" min={0} max={60} value={c.deliveryMax} onChange={(e) => setC({ ...c, deliveryMax: Number(e.target.value) })} />
          </div>
        </div>
      </div>
      <div>
        <Label htmlFor="cart-returns">Returns line under the checkout button</Label>
        <Input id="cart-returns" value={c.returnsLine} onChange={(e) => setC({ ...c, returnsLine: e.target.value })} placeholder="30-day returns" maxLength={120} />
      </div>
      <Toggle checked={c.recommendations} onChange={(recommendations) => setC({ ...c, recommendations })} label="“You may also like”: products Shopify recommends, with an Add button" />
      <Toggle checked={c.paymentIcons} onChange={(paymentIcons) => setC({ ...c, paymentIcons })} label="Payment icons" />
      <SaveBar busy={busy} onSave={() => void run("cart", c)} />
    </div>
  );
}

function GiftForm({ state, themeId, onSaved }: FormProps) {
  const [g, setG] = useState<GiftSettings>(state.gift.productHandle ? state.gift : { ...state.gift, enabled: true });
  const { busy, run } = useSave(themeId, onSaved);
  return (
    <div className="space-y-3">
      <h2 className="font-semibold">Free gift</h2>
      <p className="text-xs text-muted-foreground">
        A gift card above the buy button with an “Add free gift” button. Saving makes a Shopify discount that makes the gift free when the cart has enough of your other products.
      </p>
      <Toggle checked={g.enabled} onChange={(enabled) => setG({ ...g, enabled })} label="Offer a free gift" />
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <Label>Gift product</Label>
          <ProductSelect products={state.products} value={g.productHandle} onChange={(productHandle) => setG({ ...g, productHandle })} label="Gift product" />
        </div>
        <div>
          <Label htmlFor="gift-qty">Free with this many items or more</Label>
          <Input id="gift-qty" type="number" min={1} max={10} value={g.minQty} onChange={(e) => setG({ ...g, minQty: Number(e.target.value) })} />
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <Label htmlFor="gift-title">Title (also the discount's name at checkout)</Label>
          <Input id="gift-title" value={g.title} onChange={(e) => setG({ ...g, title: e.target.value })} placeholder="Free travel case" maxLength={80} />
        </div>
        <div>
          <Label htmlFor="gift-text">Text</Label>
          <Input id="gift-text" value={g.text} onChange={(e) => setG({ ...g, text: e.target.value })} placeholder={`Free with ${g.minQty} or more`} maxLength={160} />
        </div>
      </div>
      <SaveBar busy={busy} onSave={() => void run("gift", g)} note="The gift product needs stock in Shopify, or it can't be added to the cart." />
    </div>
  );
}

function BannerForm({ state, themeId, onSaved }: FormProps) {
  const [b, setB] = useState<Banner>(state.banner.text ? state.banner : { ...state.banner, enabled: true });
  const { busy, run } = useSave(themeId, onSaved);
  const applyPreset = (id: string) => {
    const p = BANNER_PRESETS.find((x) => x.id === id);
    if (!p) return;
    let starts = "";
    let ends = "";
    if (p.month) {
      const now = new Date();
      let year = now.getFullYear();
      if (new Date(year, p.month - 1, p.day) < new Date(now.getFullYear(), now.getMonth(), now.getDate())) year++;
      const day = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      starts = day(new Date(year, p.month - 1, p.day - 10));
      ends = day(new Date(year, p.month - 1, p.day));
    }
    setB({ ...b, enabled: true, text: p.text, background: p.background, color: p.color, starts, ends });
  };
  return (
    <div className="space-y-3">
      <h2 className="font-semibold">Announcement banner</h2>
      <div className="flex flex-wrap gap-1.5" aria-label="Seasonal designs">
        {BANNER_PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => applyPreset(p.id)}
            className="rounded-full border border-border px-2.5 py-1 text-xs hover:border-primary"
            style={{ background: p.background, color: p.color }}
          >
            {p.label}
          </button>
        ))}
      </div>
      <div className="rounded-md px-3 py-2 text-center text-sm font-medium" style={{ background: b.background, color: b.color }} aria-label="Preview">
        {b.text || "Your banner text"}
      </div>
      <Toggle checked={b.enabled} onChange={(enabled) => setB({ ...b, enabled })} label="Show the banner" />
      <div>
        <Label htmlFor="banner-text">Text</Label>
        <Input id="banner-text" value={b.text} onChange={(e) => setB({ ...b, text: e.target.value })} maxLength={200} />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <Label htmlFor="banner-link">Link (optional)</Label>
          <Input id="banner-link" value={b.link} onChange={(e) => setB({ ...b, link: e.target.value })} placeholder="/collections/all" />
        </div>
        <div className="flex gap-3">
          <label className="text-sm">
            Background
            <input type="color" className="block h-9 w-16" value={b.background} onChange={(e) => setB({ ...b, background: e.target.value })} />
          </label>
          <label className="text-sm">
            Text
            <input type="color" className="block h-9 w-16" value={b.color} onChange={(e) => setB({ ...b, color: e.target.value })} />
          </label>
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <Label htmlFor="banner-from">Show from (optional)</Label>
          <Input id="banner-from" type="date" value={b.starts} onChange={(e) => setB({ ...b, starts: e.target.value })} />
        </div>
        <div>
          <Label htmlFor="banner-until">Show until (optional)</Label>
          <Input id="banner-until" type="date" value={b.ends} onChange={(e) => setB({ ...b, ends: e.target.value })} />
        </div>
      </div>
      <SaveBar busy={busy} onSave={() => void run("banner", b)} note="Seasonal designs show for the 10 days before the day; change the dates as you like." />
    </div>
  );
}

function Analytics() {
  const load = useAction(api.storeTools.analytics);
  const [days, setDays] = useState(30);
  const [data, setData] = useState<FunctionReturnType<typeof api.storeTools.analytics> | null>(null);
  const [nonce, setNonce] = useState(0);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    load({ days })
      .then((r) => {
        if (!alive) return;
        setData(r);
        setProblem(null);
      })
      .catch((e) => alive && setProblem(errorMessage(e, "Couldn't read your orders")));
    return () => {
      alive = false;
    };
  }, [days, nonce, load]);
  const busy = !problem && data?.days !== days;
  const refresh = () => {
    setData(null);
    setNonce((n) => n + 1);
  };
  const money = (n: number) => {
    try {
      return new Intl.NumberFormat(undefined, { style: "currency", currency: data?.currency || "EUR", maximumFractionDigits: 0 }).format(n);
    } catch {
      return n.toFixed(0);
    }
  };
  const s = data?.stats;
  const pct = (n: number) => (s?.orders ? `${Math.round((n / s.orders) * 100)}%` : "–");
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-semibold mr-auto">Analytics</h2>
        <select aria-label="Period" value={days} onChange={(e) => setDays(Number(e.target.value))} className="rounded-md border border-input bg-background px-2 py-1.5 text-sm">
          {[7, 30, 90].map((d) => (
            <option key={d} value={d}>
              Last {d} days
            </option>
          ))}
        </select>
        <Button type="button" size="sm" variant="outline" onClick={refresh} disabled={busy} aria-label="Refresh">
          {busy ? <Spinner className="w-4 h-4" /> : <RefreshCw className="w-4 h-4" />}
        </Button>
      </div>
      {problem ? <p className="text-sm text-destructive">{problem}</p> : null}
      {s ? (
        <>
          <div className="grid gap-3 grid-cols-2 md:grid-cols-4">
            {[
              ["Orders", String(s.orders)],
              ["Revenue", money(s.revenue)],
              ["Average order", money(s.aov)],
              ["Items per order", String(s.unitsPerOrder)],
              ["With a bundle deal", `${s.bundleOrders} · ${pct(s.bundleOrders)}`],
              ["With an add-on", `${s.upsellOrders} · ${pct(s.upsellOrders)}`],
              ["With the free gift", `${s.giftOrders} · ${pct(s.giftOrders)}`],
            ].map(([label, value]) => (
              <div key={label} className="rounded-lg border border-border p-3">
                <p className="text-xs text-muted-foreground">{label}</p>
                <p className="text-lg font-semibold tabular-nums">{value}</p>
              </div>
            ))}
          </div>
          {s.top.length ? (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  <th className="py-1 font-medium">Top products</th>
                  <th className="py-1 font-medium text-right">Items</th>
                  <th className="py-1 font-medium text-right">Revenue</th>
                </tr>
              </thead>
              <tbody>
                {s.top.map((t) => (
                  <tr key={t.title} className="border-t border-border">
                    <td className="py-1.5 pr-2">{t.title}</td>
                    <td className="py-1.5 text-right tabular-nums">{t.units}</td>
                    <td className="py-1.5 text-right tabular-nums">{money(t.revenue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="text-sm text-muted-foreground">No orders in this period.</p>
          )}
          <p className="text-xs text-muted-foreground">
            Bundle orders count a bundle discount or 2+ of one product. Read live from Shopify (amounts and products only){data?.capped ? "; the first 1,000 orders" : ""}.
          </p>
        </>
      ) : null}
    </div>
  );
}

function ImageLab() {
  const mine = useQuery(api.imageLabData.mine, {});
  const make = useAction(api.imageLab.make);
  const remove = useMutation(api.imageLabData.remove);
  const [products, setProducts] = useState<PickedProduct[]>([]);
  const [style, setStyle] = useState<ImageStyle>("lifestyle");
  const [ratio, setRatio] = useState<(typeof IMAGE_RATIOS)[number]>("4:5");
  const [count, setCount] = useState(2);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const left = mine ? Math.max(0, mine.limit - mine.used) : null;
  const product = products[0];

  const start = async () => {
    if (!product) return;
    setBusy(true);
    try {
      const r = await make({ productId: product.productId as Id<"importedProducts">, style, ratio, count, ...(notes.trim() ? { notes: notes.trim() } : {}) });
      toast.success(`Making ${r.count} photo${r.count === 1 ? "" : "s"}… they show up below in about a minute.`);
    } catch (e) {
      toast.error(errorMessage(e, "The photos couldn't be started"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-border bg-card p-4 space-y-3">
        <h2 className="font-semibold">Your product, in a new light</h2>
        <p className="text-xs text-muted-foreground">New photos made from the product's real photo: the product stays the same, the scene changes. Mark AI photos as AI-generated where an ad platform asks.</p>
        <PageProducts
          value={products.slice(0, 1)}
          onChange={(list) => setProducts(list.slice(-1))}
          label="Product"
          optional={false}
          hint="AliExpress, your store or any store: we use its main photo. AliExpress links can take up to a minute."
        />
        <div>
          <Label>Style</Label>
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Style">
            {(Object.keys(IMAGE_STYLES) as ImageStyle[]).map((k) => (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={style === k}
                onClick={() => setStyle(k)}
                className={cn("rounded-full border px-3 py-1 text-sm", style === k ? "border-primary bg-primary/10" : "border-border text-muted-foreground hover:text-foreground")}
              >
                {IMAGE_STYLES[k].label}
              </button>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap gap-3">
          <label className="text-sm">
            Shape
            <select value={ratio} onChange={(e) => setRatio(e.target.value as typeof ratio)} className="block rounded-md border border-input bg-background px-2 py-1.5 text-sm">
              {IMAGE_RATIOS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            Photos
            <select value={count} onChange={(e) => setCount(Number(e.target.value))} className="block rounded-md border border-input bg-background px-2 py-1.5 text-sm">
              {Array.from({ length: MAX_LAB_PHOTOS }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
        </div>
        <textarea
          aria-label="Describe the photo (optional)"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={2}
          maxLength={400}
          placeholder="Describe the photo, optional: e.g. on a bed with white linen, morning light, a woman in her 40s"
          className={field}
        />
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" onClick={() => void start()} disabled={!product || busy || left === 0 || mine?.ready === false}>
            {busy ? <Spinner className="w-4 h-4 mr-2" /> : <ImagePlus className="w-4 h-4 mr-2" />} Create
          </Button>
          {left !== null ? <span className="text-xs text-muted-foreground">{mine?.limit ? `${left} photos left today` : "Image Lab is part of Pro."}</span> : null}
          {mine?.ready === false ? <span className="text-xs text-warn">Image Lab isn't switched on yet.</span> : null}
        </div>
      </div>
      {mine?.photos.length ? (
        <div className="space-y-2">
          <h2 className="font-semibold">Your photos</h2>
          <ul className="grid gap-3 grid-cols-2 sm:grid-cols-3 lg:grid-cols-4">
            {mine.photos.map((p) => (
              <li key={p._id} className="rounded-lg border border-border overflow-hidden bg-card">
                <div className="aspect-square bg-muted/40 grid place-items-center">
                  {p.url ? (
                    <img src={p.url} alt={`${p.productTitle}, ${p.style}`} className="w-full h-full object-cover" loading="lazy" />
                  ) : p.status === "making" ? (
                    <Spinner className="w-5 h-5" />
                  ) : (
                    <p className="text-xs text-destructive p-2 text-center">{p.error ?? "Failed"}</p>
                  )}
                </div>
                <div className="flex items-center gap-1 p-2 text-xs">
                  <span className="truncate mr-auto" title={p.productTitle}>
                    {IMAGE_STYLES[p.style as ImageStyle]?.label ?? p.style}
                  </span>
                  {p.url ? (
                    <a href={p.url} download target="_blank" rel="noreferrer" aria-label="Download" className="p-1 text-muted-foreground hover:text-foreground">
                      <Download className="w-4 h-4" />
                    </a>
                  ) : null}
                  <button type="button" aria-label="Delete" onClick={() => void remove({ id: p._id })} className="p-1 text-muted-foreground hover:text-destructive">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
