import { Suspense, useEffect, useRef } from "react";
import { MotionConfig } from "motion/react";
import { Link, Outlet, useLocation } from "react-router-dom";
import { useAction, useQuery } from "convex/react";
import { ExternalLink, LogOut, Rocket, Wand2, Wrench } from "lucide-react";
import { api } from "@/convex/_generated/api.js";
import AiModelPicker from "@/components/AiModelPicker.tsx";
import Logo from "@/components/Logo.tsx";
import { PageLoading } from "@/components/PageLoading.tsx";
import { Avatar, AvatarFallback } from "@/components/ui/avatar.tsx";
import { useAuth } from "@/hooks/use-auth.ts";
import { useScrollMemory } from "@/hooks/use-history-state.ts";
import { mainUrl } from "@/lib/cloner.ts";
import { setDisplayCurrency } from "@/lib/money.ts";
import { cn } from "@/lib/utils.ts";

// The shell of the separate Launch + Page Builder site (src/ClonerApp.tsx): the same accounts and backend as the main dashboard.
const NAV = [
  { href: "/launch", label: "Launch a store", icon: Rocket },
  { href: "/page-builder", label: "Builder", icon: Wand2 },
  { href: "/tools", label: "Tools", icon: Wrench },
];

export default function ClonerLayout() {
  const location = useLocation();
  const mainRef = useRef<HTMLElement>(null);
  useScrollMemory(mainRef);
  const { user, signout } = useAuth();
  const refreshMyPlan = useAction(api.proPlan.refreshMyPlan);
  // The user's display currency for every amount on the page (lib/money.ts), like the main dashboard.
  const currency = useQuery(api.currency.mine, {});
  if (currency) setDisplayCurrency(currency.code, currency.rate);

  // Re-read the plan when pages open (the server checks at most every 2 minutes), as the main dashboard does.
  useEffect(() => {
    if (user) refreshMyPlan({}).catch(() => {});
  }, [user, location.pathname, refreshMyPlan]);

  const initials = user?.profile?.name
    ? user.profile.name.split(" ").map((n: string) => n[0]).join("").slice(0, 2).toUpperCase()
    : "U";
  const isActive = (href: string) => location.pathname === href || location.pathname.startsWith(`${href}/`) || (href === "/launch" && location.pathname === "/launches");

  return (
    <MotionConfig reducedMotion="user">
      <div className="flex h-screen flex-col bg-background overflow-hidden">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[100] focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-sm focus:font-semibold focus:text-primary-foreground"
        >
          Skip to content
        </a>
        <header className="flex h-14 shrink-0 items-center gap-2 border-b border-border bg-sidebar px-3 sm:px-5">
          <Link to="/launch" className="flex items-center gap-2 mr-2 sm:mr-4" aria-label="AdSpy Pro Launch home">
            <Logo />
          </Link>
          <nav aria-label="Pages" className="flex items-center gap-1">
            {NAV.map((item) => (
              <Link
                key={item.href}
                to={item.href}
                aria-current={isActive(item.href) ? "page" : undefined}
                className={cn(
                  "flex items-center gap-2 rounded-lg px-3 h-10 text-sm font-medium transition-colors",
                  isActive(item.href) ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-secondary hover:text-foreground",
                )}
              >
                <item.icon className="w-4 h-4 shrink-0" />
                <span className="hidden sm:inline">{item.label}</span>
                <span className="sm:hidden">{item.label.split(" ")[0]}</span>
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-1 sm:gap-2">
            <AiModelPicker />
            <a
              href={mainUrl("/dashboard")}
              className="hidden sm:flex items-center gap-1.5 rounded-lg px-3 h-10 text-sm font-medium text-muted-foreground hover:bg-secondary hover:text-foreground"
            >
              AdSpy Pro <ExternalLink className="w-3.5 h-3.5" />
            </a>
            <Avatar className="w-7 h-7">
              <AvatarFallback className="bg-primary/20 text-primary text-xs font-bold">{initials}</AvatarFallback>
            </Avatar>
            <button
              type="button"
              onClick={() => signout()}
              aria-label="Sign out"
              className="flex items-center justify-center rounded-lg h-10 w-10 text-muted-foreground hover:bg-secondary hover:text-foreground"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>
        <main ref={mainRef} id="main" tabIndex={-1} className="flex-1 overflow-y-auto focus:outline-none">
          {/* Remount pages when the currency changes so every amount updates. */}
          <Suspense fallback={<PageLoading />}>
            <Outlet key={currency?.code ?? "USD"} />
          </Suspense>
        </main>
      </div>
    </MotionConfig>
  );
}
