import { Suspense, lazy, useEffect } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { DefaultProviders } from "./components/providers/default.tsx";
import { DashboardGuard } from "./components/DashboardGuard.tsx";
import { PageLoading } from "./components/PageLoading.tsx";
import { mainUrl } from "./lib/cloner.ts";
import { useServiceWorker } from "./hooks/use-service-worker.ts";

// The separate Launch + Page Builder site (see lib/cloner.ts): the same pages and Convex backend as the main dashboard,
// in a small shell of their own. Chosen by the host in main.tsx. Pages link to /dashboard/... paths; those that exist
// here go to their short address and everything else opens on the main site.
const AuthCallback = lazy(() => import("./pages/auth/Callback.tsx"));
const LoginPage = lazy(() => import("./pages/auth/Login.tsx"));
const ClonerLayout = lazy(() => import("./pages/cloner/ClonerLayout.tsx"));
const LaunchesPage = lazy(() => import("./pages/dashboard/launches/page.tsx"));
const PageBuilderPage = lazy(() => import("./pages/dashboard/page-builder/page.tsx"));
const ToolsPage = lazy(() => import("./pages/dashboard/tools/page.tsx"));

/** A shared page's /dashboard/... link on this site: the short path, keeping its ?query (e.g. the Builder's ?id=). */
function ShortPath({ to }: { to: string }) {
  const { search, hash } = useLocation();
  return <Navigate to={`${to}${search}${hash}`} replace />;
}

/** Opens the same path on the main site (links in the shared pages to products, settings, winners…). */
export function MainSiteRedirect() {
  const { pathname, search, hash } = useLocation();
  useEffect(() => {
    window.location.replace(mainUrl(`${pathname}${search}${hash}`));
  }, [pathname, search, hash]);
  return <PageLoading fullScreen />;
}

export function ClonerRoutes() {
  return (
    <Suspense fallback={<PageLoading fullScreen />}>
      <Routes>
        <Route path="/" element={<Navigate to="/launch" replace />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/auth/callback" element={<AuthCallback />} />
        {["/signup", "/sign-up", "/sign-in", "/signin", "/register"].map((path) => (
          <Route key={path} path={path} element={<Navigate to="/login" replace />} />
        ))}
        <Route
          element={
            <DashboardGuard text="Launch a store from a winning product and build pages from a screenshot or a link.">
              <ClonerLayout />
            </DashboardGuard>
          }
        >
          <Route path="/launch" element={<LaunchesPage />} />
          <Route path="/launch/shopify-callback" element={<LaunchesPage />} />
          <Route path="/launches" element={<Navigate to="/launch" replace />} />
          <Route path="/page-builder" element={<PageBuilderPage />} />
          <Route path="/tools" element={<ToolsPage />} />
        </Route>
        {/* Links inside the shared pages */}
        <Route path="/dashboard/launch" element={<ShortPath to="/launch" />} />
        <Route path="/dashboard/launches" element={<ShortPath to="/launch" />} />
        <Route path="/dashboard/page-builder" element={<ShortPath to="/page-builder" />} />
        <Route path="/dashboard/tools" element={<ShortPath to="/tools" />} />
        <Route path="/dashboard/*" element={<MainSiteRedirect />} />
        <Route path="*" element={<Navigate to="/launch" replace />} />
      </Routes>
    </Suspense>
  );
}

export default function ClonerApp() {
  useServiceWorker();
  return (
    <DefaultProviders defaultTheme="dark" storageKey="adspy-theme">
      <BrowserRouter>
        <ClonerRoutes />
      </BrowserRouter>
    </DefaultProviders>
  );
}
