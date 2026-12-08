import { Suspense } from "react";
import { MotionConfig } from "motion/react";
import { Link, useLocation, Outlet } from "react-router-dom";
import { PageLoading } from "@/components/PageLoading.tsx";
import { cn } from "@/lib/utils.ts";
import {
  LayoutDashboard,
  TrendingUp,
  Search,
  BookmarkCheck,
  Bell,
  Bot,
  Sparkles,
  Settings,
  LogOut,
  Store,
  LineChart,
  ShieldCheck,
  Puzzle,
  Trophy,
  ShoppingBag, Rocket, Menu, BookOpen, Tags, Wand2, Clapperboard, PiggyBank, PackageCheck, ClipboardCheck, Wrench } from "lucide-react";
import { useAuth } from "@/hooks/use-auth.ts";
import { useUserPlan } from "@/hooks/use-user-plan.ts";
import { useEffect, useRef, useState } from "react";
import { useScrollMemory } from "@/hooks/use-history-state.ts";
import { useAction, useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api.js";
import { Badge } from "@/components/ui/badge.tsx";
import { Avatar, AvatarFallback } from "@/components/ui/avatar.tsx";
import AIAssistant from "./ai/AIAssistant.tsx";
import { openAssistant } from "@/lib/assistant.ts";
import { setDisplayCurrency } from "@/lib/money.ts";
import { clearReferral, pendingReferral } from "@/lib/referral.ts";
import Logo from "@/components/Logo.tsx";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet.tsx";
import OnboardingDialog from "./OnboardingDialog.tsx";

type NavItem = { icon: typeof Search; label: string; href: string; short?: string; badge?: string };

// Dashboard sits above the labelled groups. `short` is the label in the bottom bar on phones and tablets.
const homeItem: NavItem = { icon: LayoutDashboard, label: "Dashboard", href: "/dashboard", short: "Home" };
const navGroups: { label: string; items: NavItem[] }[] = [
  {
    label: "Find",
    items: [
      { icon: Trophy, label: "Winning Products", href: "/dashboard/winners", short: "Winners" },
      { icon: TrendingUp, label: "All products", href: "/dashboard/products" },
      { icon: Search, label: "Ad Spy", href: "/dashboard/ad-spy" },
      { icon: Tags, label: "Offer Search", href: "/dashboard/offer-search", badge: "NEW" },
      { icon: ShoppingBag, label: "TikTok Shop", href: "/dashboard/tiktok-shop" },
      { icon: Sparkles, label: "Hooks of the week", href: "/dashboard/hooks", short: "Hooks" },
    ],
  },
  {
    label: "Analyze",
    items: [
      { icon: LineChart, label: "Research", href: "/dashboard/research" },
      { icon: Store, label: "Stores", href: "/dashboard/stores" },
    ],
  },
  {
    label: "Launch",
    items: [
      { icon: Rocket, label: "Launch", href: "/dashboard/launch" },
      { icon: Clapperboard, label: "AI Studio", href: "/dashboard/studio", badge: "NEW" },
      { icon: Wand2, label: "Screenshot to page", href: "/dashboard/page-builder", badge: "NEW" },
      { icon: Wrench, label: "Store tools", href: "/dashboard/tools", badge: "NEW" },
      { icon: BookmarkCheck, label: "Saved", href: "/dashboard/saved" },
    ],
  },
  {
    label: "Your store",
    items: [
      { icon: PiggyBank, label: "Profit", href: "/dashboard/profit", badge: "NEW" },
      { icon: PackageCheck, label: "Orders", href: "/dashboard/orders", badge: "NEW" },
      { icon: ClipboardCheck, label: "Ad queue", href: "/dashboard/ad-queue", badge: "NEW" },
    ],
  },
  {
    label: "Account",
    items: [
      { icon: Bell, label: "Alerts", href: "/dashboard/alerts" },
      { icon: Bot, label: "AI Agents", href: "/dashboard/agents" },
      { icon: BookOpen, label: "Knowledge", href: "/dashboard/knowledge" },
      { icon: Puzzle, label: "Chrome Extension", href: "/dashboard/extension" },
      { icon: Settings, label: "Settings", href: "/dashboard/settings" },
    ],
  },
];
const adminItem: NavItem = { icon: ShieldCheck, label: "Admin", href: "/dashboard/admin" };

// The bottom bar on phones and tablets: these 4 and "More" (5 at 360px wide), which opens every page.
const allItems = [homeItem, ...navGroups.flatMap((g) => g.items)];
const bottomItems = ["/dashboard", "/dashboard/winners", "/dashboard/ad-spy", "/dashboard/launch"].map(
  (href) => allItems.find((i) => i.href === href)!,
);

const planColors: Record<string, string> = {
  starter: "bg-chart-3/10 text-chart-3 border-chart-3/20",
  pro: "bg-primary/10 text-primary border-primary/20",
  agency: "bg-chart-4/10 text-chart-4 border-chart-4/20",
  none: "bg-muted text-muted-foreground border-border",
};

export default function DashboardLayout() {

  const location = useLocation();
  // Back to a list lands where the user left it (the page scrolls inside <main>, not the window).
  const mainRef = useRef<HTMLElement>(null);
  useScrollMemory(mainRef);
  const { user, signout } = useAuth();
  const { plan } = useUserPlan();
  const isAdmin = useQuery(api.users.isAdmin);
  const unreadCount = useQuery(api.notifications.getUnreadCount, user ? {} : "skip");
  const refreshMyPlan = useAction(api.proPlan.refreshMyPlan);
  // The user's display currency for every amount on the page (lib/money.ts).
  const currency = useQuery(api.currency.mine, {});
  if (currency) setDisplayCurrency(currency.code, currency.rate);

  // Re-read the plan from the AdSpy Pro backend when pages open (the server
  // checks at most every 2 minutes), so an ended subscription shows as Free.
  useEffect(() => {
    if (user) refreshMyPlan({}).catch(() => {});
  }, [user, location.pathname, refreshMyPlan]);

  // Came through an affiliate link (src/lib/referral.ts): link this account once.
  const claimReferral = useMutation(api.affiliates.claimReferral);
  useEffect(() => {
    const code = user ? pendingReferral() : null;
    if (code) claimReferral({ code }).then(clearReferral, () => {});
  }, [user, claimReferral]);

  const initials = user?.profile?.name
    ? user.profile.name.split(" ").map((n: string) => n[0]).join("").slice(0, 2).toUpperCase()
    : "U";

  const [moreOpen, setMoreOpen] = useState(false);
  const isActive = (href: string) => (href === "/dashboard" ? location.pathname === "/dashboard" : location.pathname.startsWith(href));
  const groups = isAdmin
    ? navGroups.map((g) => (g.label === "Account" ? { ...g, items: [...g.items, adminItem] } : g))
    : navGroups;
  const unreadLabel = !!unreadCount && unreadCount > 0 ? (unreadCount > 9 ? "9+" : String(unreadCount)) : null;

  const sidebarLink = (item: NavItem) => (
    <li key={item.href}>
      <Link
        to={item.href}
        aria-current={isActive(item.href) ? "page" : undefined}
        className={cn(
          "flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer",
          isActive(item.href)
            ? "bg-primary/10 text-primary"
            : "text-muted-foreground hover:text-foreground hover:bg-secondary"
        )}
      >
        <item.icon className="w-4 h-4 shrink-0" />
        <span className="flex-1">{item.label}</span>
        {item.badge && <span className="text-xs leading-none font-bold tracking-wide bg-brand text-neutral-950 px-1.5 py-1 rounded-full">{item.badge}</span>}
        {item.href === "/dashboard/alerts" && unreadLabel && (
          <span className="text-xs bg-primary text-primary-foreground px-1.5 py-0.5 rounded-full font-medium min-w-[18px] text-center">
            {unreadLabel}
          </span>
        )}
      </Link>
    </li>
  );
  const sheetLink = (item: NavItem) => (
    <li key={item.href}>
      <Link
        to={item.href}
        aria-current={isActive(item.href) ? "page" : undefined}
        onClick={() => setMoreOpen(false)}
        className={cn(
          "flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium",
          isActive(item.href) ? "bg-primary/10 text-primary" : "text-foreground hover:bg-secondary",
        )}
      >
        <item.icon className="w-4 h-4 shrink-0" />
        <span className="flex-1 min-w-0 truncate">{item.label}</span>
        {item.badge && <span className="text-xs leading-none font-bold tracking-wide bg-brand text-neutral-950 px-1.5 py-1 rounded-full shrink-0">{item.badge}</span>}
        {item.href === "/dashboard/alerts" && unreadLabel && (
          <span className="text-xs bg-primary text-primary-foreground px-1.5 py-0.5 rounded-full font-medium">{unreadLabel}</span>
        )}
      </Link>
    </li>
  );
  // Small muted heading above each group; not a link.
  const groupLabel = (label: string) => (
    <div className="px-3 pt-1 pb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground select-none">{label}</div>
  );

  return (
    <MotionConfig reducedMotion="user">
    <div className="flex h-screen bg-background overflow-hidden">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[100] focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-sm focus:font-semibold focus:text-primary-foreground"
      >
        Skip to content
      </a>
      {/* Sidebar — desktop */}
      <aside className="hidden lg:flex flex-col w-60 border-r border-border bg-sidebar shrink-0">
        {/* Logo */}
        <div className="flex items-center px-5 h-14 border-b border-border">
          <Logo />
        </div>
        <div className="px-3 pt-3">
          <button
            type="button"
            onClick={openAssistant}
            className="w-full flex items-center justify-center gap-2 rounded-lg bg-primary text-primary-foreground px-3 py-2 text-sm font-semibold hover:opacity-90 transition-opacity cursor-pointer"
          >
            <Sparkles className="w-4 h-4" />
            Ask AI
          </button>
        </div>

        {/* Nav: Dashboard, then the labelled groups */}
        <nav className="flex-1 overflow-y-auto py-2 px-3">
          <ul>{sidebarLink(homeItem)}</ul>
          {groups.map((g) => (
            <div key={g.label} className="mt-2">
              {groupLabel(g.label)}
              <ul>{g.items.map(sidebarLink)}</ul>
            </div>
          ))}
        </nav>

        {/* User */}
        <div className="border-t border-border p-3">
          <div className="flex items-center gap-2.5 px-2 py-2 rounded-lg">
            <Avatar className="w-7 h-7">
              <AvatarFallback className="bg-primary/20 text-primary text-xs font-bold">
                {initials}
              </AvatarFallback>
            </Avatar>
            <div className="flex-1 min-w-0">
              <div className="text-xs font-medium truncate">{user?.profile?.name ?? "User"}</div>
              <Badge
                variant="outline"
                className={cn("text-xs px-1.5 py-0 capitalize mt-0.5", planColors[plan])}
              >
                {plan === "none" ? "Free" : plan}
              </Badge>
            </div>
            <button
              onClick={() => signout()}
              aria-label="Sign out"
              className="p-1 rounded hover:bg-secondary transition-colors cursor-pointer text-muted-foreground hover:text-foreground"
              title="Sign out"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main content */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Top bar — mobile */}
        <header className="lg:hidden flex items-center justify-between px-4 h-14 border-b border-border bg-sidebar shrink-0">
          <Logo />
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={openAssistant}
              aria-label="Ask AI assistant"
              className="flex items-center gap-1.5 px-3 h-10 rounded-lg text-xs font-semibold bg-primary text-primary-foreground cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Ask AI
            </button>
            {isAdmin && (
              <Link
                to="/dashboard/admin"
                className={cn(
                  "flex items-center gap-1.5 px-3 h-10 rounded-lg text-xs font-semibold border transition-colors cursor-pointer",
                  location.pathname.startsWith("/dashboard/admin")
                    ? "bg-primary text-primary-foreground border-primary"
                    : "bg-primary/10 text-primary border-primary/20"
                )}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                Admin
              </Link>
            )}
            <Avatar className="w-7 h-7">
              <AvatarFallback className="bg-primary/20 text-primary text-xs font-bold">
                {initials}
              </AvatarFallback>
            </Avatar>
          </div>
        </header>

        {/* Page content */}
        <main ref={mainRef} id="main" tabIndex={-1} className="flex-1 overflow-y-auto pb-16 lg:pb-0 focus:outline-none">
          {/* Remount pages when the currency changes so every amount updates. */}
          {/* Pages load on first open (App.tsx); the sidebar stays while they do. */}
          <Suspense fallback={<PageLoading />}>
            <Outlet key={currency?.code ?? "USD"} />
          </Suspense>
        </main>
        <AIAssistant />
        <OnboardingDialog />

        {/* Bottom nav — mobile */}
        <nav className="lg:hidden fixed bottom-0 left-0 right-0 flex border-t border-border bg-sidebar z-50 pb-[env(safe-area-inset-bottom)]">
          {bottomItems.map((item) => {
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                to={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex-1 min-w-0 flex flex-col items-center gap-1 py-2.5 px-0.5 text-xs font-medium transition-colors cursor-pointer",
                  active ? "text-primary" : "text-muted-foreground"
                )}
              >
                <item.icon className="w-5 h-5" />
                <span className="text-xs leading-tight text-center whitespace-nowrap">{item.short ?? item.label}</span>
              </Link>
            );
          })}
          <button
            type="button"
            onClick={() => setMoreOpen(true)}
            aria-label="More: all pages"
            className={cn(
              "relative flex-1 min-w-0 flex flex-col items-center gap-1 py-2.5 px-0.5 text-xs font-medium transition-colors cursor-pointer",
              !bottomItems.some((i) => isActive(i.href)) ?"text-primary" : "text-muted-foreground",
            )}
          >
            <Menu className="w-5 h-5" />
            <span className="text-xs leading-tight text-center whitespace-nowrap">More</span>
            {!!unreadCount && unreadCount > 0 && <span className="absolute top-2 right-[calc(50%-14px)] w-2 h-2 rounded-full bg-primary" aria-hidden />}
          </button>
        </nav>
        <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
          <SheetContent side="bottom" className="lg:hidden max-h-[85vh] overflow-y-auto pb-[calc(1rem+env(safe-area-inset-bottom))]">
            <SheetHeader>
              <SheetTitle>All pages</SheetTitle>
            </SheetHeader>
            <div className="px-4 space-y-3">
              <ul className="grid grid-cols-2 sm:grid-cols-3 gap-1">{sheetLink(homeItem)}</ul>
              {groups.map((g) => (
                <div key={g.label}>
                  {groupLabel(g.label)}
                  <ul className="grid grid-cols-2 sm:grid-cols-3 gap-1">{g.items.map(sheetLink)}</ul>
                </div>
              ))}
            </div>
            <div className="px-4 pt-2">
              <button
                type="button"
                onClick={() => signout()}
                className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg text-sm font-medium border border-border text-muted-foreground hover:text-foreground"
              >
                <LogOut className="w-4 h-4" />
                Sign out
              </button>
            </div>
          </SheetContent>
        </Sheet>
      </div>
    </div>
    </MotionConfig>
  );
}
