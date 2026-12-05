import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { getFunctionName } from "convex/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import LaunchStarter from "./LaunchStarter.tsx";

const state: { quota: unknown } = { quota: null };
vi.mock("convex/react", () => ({
  useQuery: (ref: unknown) => (getFunctionName(ref as never) === "launch:myQuota" ? state.quota : undefined),
  useAction: () => vi.fn(),
  useMutation: () => vi.fn(),
}));
vi.mock("@/components/ConnectShopify.tsx", () => ({ default: () => <p>connect-shopify</p> }));
vi.mock("@/pages/dashboard/products/_components/LaunchDialog.tsx", () => ({ default: () => null }));

const ready = { store: { shopName: "My Store", shopDomain: "my.myshopify.com", currency: "DKK" }, allowed: { left: 5, limit: 5, storesLeft: 3, storesLimit: 3 } };
const show = (props: { show?: "both" | "link" | "mirror" } = {}, url = "/") =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <LaunchStarter {...props} />
    </MemoryRouter>,
  );
const hidden = (name: RegExp) => screen.getByRole("button", { name }).closest("form")!.className.includes("hidden");

beforeEach(() => {
  state.quota = ready;
  sessionStorage.clear();
});

describe("Launch starter", () => {
  it("shows both forms, as on the Launch page", () => {
    show();
    expect(screen.getByRole("button", { name: "Read product" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Mirror this page" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "How to launch" })).toBeInTheDocument();
  });

  it("shows only the product form for a product page", () => {
    show({ show: "link" });
    expect(hidden(/Read product/)).toBe(false);
    expect(hidden(/Mirror this page/)).toBe(true);
    expect(screen.getByRole("group", { name: "How to launch" }).className).toContain("hidden");
  });

  it("shows only the mirror form for a full store clone", () => {
    show({ show: "mirror" });
    expect(hidden(/Mirror this page/)).toBe(false);
    expect(hidden(/Read product/)).toBe(true);
  });

  it("asks for the Shopify store first when none is connected", () => {
    state.quota = { store: null, allowed: ready.allowed };
    show({ show: "link" });
    expect(screen.getByText("connect-shopify")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Read product" })).toBeNull();
  });

  it("keeps a page to mirror while the store or plan is missing, but only where the mirror form is", () => {
    state.quota = { store: null, allowed: null };
    show({ show: "mirror" }, "/?mirror=https://store.com");
    expect(screen.getByRole("status")).toHaveTextContent("store.com");
    expect(screen.getByText("connect-shopify")).toBeInTheDocument();
  });

  it("doesn't mention a mirror waiting on the product page tab", () => {
    state.quota = { store: null, allowed: null };
    sessionStorage.setItem("adspy.launch.mirror", "https://store.com");
    show({ show: "link" });
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("takes up to 9 more products for a Full store and counts them", () => {
    show({ show: "mirror" });
    expect(screen.getByLabelText(/More products/)).toBeInTheDocument();
    expect(screen.getByText(/up to 9 more links/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/More products/), { target: { value: "https://a.com/p/1\nhttps://a.com/p/2\nnope\nhttps://a.com/p/1" } });
    expect(screen.getByText(/2 products \+ the store's own = 3 of 10/)).toBeInTheDocument();
    const many = Array.from({ length: 14 }, (_, i) => `https://a.com/p/${i}`).join("\n");
    fireEvent.change(screen.getByLabelText(/More products/), { target: { value: many } });
    expect(screen.getByText(/9 products \+ the store's own = 10 of 10/)).toBeInTheDocument();
  });
});
