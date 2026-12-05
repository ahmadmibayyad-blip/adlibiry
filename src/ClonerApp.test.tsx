import { render, screen, waitFor } from "@testing-library/react";
import { Outlet, MemoryRouter, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ClonerRoutes } from "./ClonerApp.tsx";

vi.mock("./components/providers/default.tsx", () => ({ DefaultProviders: ({ children }: { children: React.ReactNode }) => children }));
vi.mock("./hooks/use-service-worker.ts", () => ({ useServiceWorker: () => {} }));
vi.mock("./components/DashboardGuard.tsx", () => ({ DashboardGuard: ({ children }: { children: React.ReactNode }) => <div data-testid="guard">{children}</div> }));
vi.mock("./pages/cloner/ClonerLayout.tsx", () => ({ default: () => <div data-testid="layout"><Outlet /></div> }));
vi.mock("./pages/dashboard/launches/page.tsx", () => ({ default: () => <p>Launches page</p> }));
vi.mock("./pages/dashboard/page-builder/page.tsx", () => ({ default: () => <p>Page Builder page</p> }));
vi.mock("./pages/auth/Login.tsx", () => ({ default: () => <p>Login page</p> }));
vi.mock("./pages/auth/Callback.tsx", () => ({ default: () => <p>Callback</p> }));

const replace = vi.fn();
function Here() {
  return <output data-testid="at">{useLocation().pathname}</output>;
}
const show = (url: string) =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <ClonerRoutes />
      <Here />
    </MemoryRouter>,
  );

beforeEach(() => {
  replace.mockClear();
  vi.stubGlobal("location", { ...window.location, replace });
});
afterEach(() => vi.unstubAllGlobals());

describe("cloner site routes", () => {
  it("opens on the Launch page, inside the signed-in shell", async () => {
    show("/");
    expect(await screen.findByText("Launches page")).toBeInTheDocument();
    expect(screen.getByTestId("guard")).toContainElement(screen.getByTestId("layout"));
    expect(screen.getByTestId("at")).toHaveTextContent("/launch");
  });

  it("has Page Builder and Shopify's return page", async () => {
    show("/page-builder");
    expect(await screen.findByText("Page Builder page")).toBeInTheDocument();
    show("/launch/shopify-callback?shopify=connected");
    expect((await screen.findAllByText("Launches page")).length).toBeGreaterThan(0);
  });

  it("serves sign-in without the shell", async () => {
    show("/login");
    expect(await screen.findByText("Login page")).toBeInTheDocument();
    expect(screen.queryByTestId("guard")).toBeNull();
  });

  it("maps the shared pages' /dashboard links to its own short addresses", async () => {
    show("/dashboard/launch");
    expect(await screen.findByText("Launches page")).toBeInTheDocument();
    expect(screen.getByTestId("at")).toHaveTextContent("/launch");
  });

  it("opens every other /dashboard page on the main site, with its path and query", async () => {
    show("/dashboard/products/abc?tab=ads");
    await waitFor(() => expect(replace).toHaveBeenCalledWith("https://adspypro.net/dashboard/products/abc?tab=ads"));
    expect(screen.queryByText("Launches page")).toBeNull();
  });

  it("sends unknown addresses to Launch", async () => {
    show("/nowhere");
    expect(await screen.findByText("Launches page")).toBeInTheDocument();
  });
});
