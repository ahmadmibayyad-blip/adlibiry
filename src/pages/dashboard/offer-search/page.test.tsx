import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Link, MemoryRouter } from "react-router-dom";
import { getFunctionName } from "convex/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import OfferSearchPage from "./page.tsx";

const state: { search: unknown } = { search: null };
const findMore = vi.fn(async (_: unknown) => ({ ok: true }));
const start = vi.fn(async (_: unknown) => ({ id: "s2", cached: false }));

vi.mock("convex/react", () => ({
  useQuery: (ref: unknown, args?: unknown) => {
    if (args === "skip") return undefined;
    const name = getFunctionName(ref as never);
    if (name === "offerSearch:recent") return { used: 1, limit: 30, searches: [] };
    if (name === "offerSearch:get") return state.search;
    if (name === "onboarding:mine") return null;
    return [];
  },
  useAction: (ref: unknown) => (getFunctionName(ref as never) === "offerSearch:findMore" ? findMore : start),
  useMutation: () => vi.fn(),
}));
vi.mock("@/components/AddToCollection.tsx", () => ({ default: () => null }));

const done = (extra: object = {}) => ({
  _id: "s1", country: "NL", offer: "bxgy", phrases: ["2+1 gratis"], status: "done", createdAt: "2026-10-22T00:00:00Z", adsFound: 3,
  stores: [{ host: "relivex.nl", advertisers: ["ReliveX"], ads: 3, copies: 3, oldestDays: 9, offers: [], productPaths: [], sample: [] }],
  ...extra,
});
const show = (url = "/dashboard/offer-search?id=s1") =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <OfferSearchPage />
    </MemoryRouter>,
  );

beforeEach(() => {
  state.search = done();
  findMore.mockClear();
});

describe("Offer Search page", () => {
  it("finds more stores for an offer search", async () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: "Find more stores (+150 ads)" }));
    await waitFor(() => expect(findMore).toHaveBeenCalledWith({ id: "s1" }));
  });

  it("says when more stores are being found, and when every phrase was searched", () => {
    state.search = done({ moreStatus: "running" });
    const { unmount } = show();
    expect(screen.getByText("Finding more stores…")).toBeInTheDocument();
    unmount();
    state.search = done({ moreStatus: "done" });
    show();
    expect(screen.getByText("All phrases searched")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Find more/ })).toBeNull();
  });

  it("searches only the ads that started in the chosen dates", async () => {
    start.mockClear();
    show();
    fireEvent.change(screen.getByLabelText("Ads started from"), { target: { value: "2026-11-01" } });
    fireEvent.change(screen.getByLabelText("Ads started to"), { target: { value: "2026-11-30" } });
    fireEvent.click(screen.getByRole("button", { name: "Search" }));
    await waitFor(() => expect(start).toHaveBeenCalledWith(expect.objectContaining({ dateFrom: "2026-11-01", dateTo: "2026-11-30" })));
  });

  it("lets a failed Find more be tried again", async () => {
    state.search = done({ moreStatus: "failed" });
    show();
    expect(screen.getByText("The last try didn't finish.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Find more stores (+150 ads)" }));
    await waitFor(() => expect(findMore).toHaveBeenCalledWith({ id: "s1" }));
  });

  it("says while it compares the stores' ad pictures with the product photo", () => {
    state.search = done({ offer: undefined, loose: true, productImage: "https://cdn.shopify.com/vest.jpg", pictureStatus: "running" });
    show();
    expect(screen.getByText("Comparing each store's ad pictures with the product photo…")).toBeInTheDocument();
  });

  it("searches the made-up names of the best stores' products to find other sellers", async () => {
    start.mockClear();
    state.search = done({
      stores: [{
        host: "relivex.nl", advertisers: ["ReliveX"], ads: 3, copies: 3, oldestDays: 9, offers: [], productPaths: [], sample: [],
        shopify: true, dropship: { score: 4, likely: true, type: "hero", reasons: [] },
        products: [{ handle: "v", url: "https://relivex.nl/products/v", title: "PowerVest™ compressie vest" }],
      }],
    });
    show();
    expect(screen.getByText(/Searches PowerVest in Netherlands/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Find other sellers of these products" }));
    await waitFor(() => expect(start).toHaveBeenCalledWith({ country: "NL", keywords: ["PowerVest"] }));
  });

  it("has no other-sellers button when no store has a made-up product name", () => {
    show();
    expect(screen.queryByRole("button", { name: /other sellers/ })).toBeNull();
  });

  it("has no Find more for the user's own words", () => {
    state.search = done({ offer: undefined });
    show();
    expect(screen.queryByRole("button", { name: /Find more/ })).toBeNull();
  });

  it("switches to the product's name when Who else sells this is clicked on this page", () => {
    render(
      <MemoryRouter initialEntries={["/dashboard/offer-search?id=s1"]}>
        <Link to="/dashboard/offer-search?country=NL&words=Magnetische+Inlegzolen">who else</Link>
        <OfferSearchPage />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByText("who else"));
    expect(screen.getByDisplayValue("Magnetische Inlegzolen")).toBeInTheDocument();
  });

  it("starts from a product name sent by Who else sells this", () => {
    state.search = null;
    show("/dashboard/offer-search?country=NL&words=Magnetische%20Inlegzolen");
    expect(screen.getByDisplayValue("Magnetische Inlegzolen")).toBeInTheDocument();
  });
});
