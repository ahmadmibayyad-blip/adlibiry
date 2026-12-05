import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import PageBuilderPage from "./page.tsx";

vi.mock("convex/react", () => ({ useQuery: () => undefined, useAction: () => vi.fn(), useMutation: () => vi.fn() }));
vi.mock("./PageProducts.tsx", () => ({ default: () => null }));
vi.mock("@/components/LinkScreenshot.tsx", () => ({ default: () => null }));
vi.mock("@/components/ConfirmAction.tsx", () => ({ default: () => null }));
vi.mock("@/pages/dashboard/launches/_components/LaunchStarter.tsx", () => ({ default: ({ show }: { show?: string }) => <p>starter:{show}</p> }));

function Where() {
  const l = useLocation();
  return <output data-testid="where">{l.search}</output>;
}
const show = (url = "/dashboard/page-builder") =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <PageBuilderPage />
      <Where />
    </MemoryRouter>,
  );

describe("Builder", () => {
  it("opens on the landing page builder", () => {
    show();
    expect(screen.getByRole("heading", { name: "Builder" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Screenshot to page" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Landing page" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByText(/starter:/)).toBeNull();
  });

  it("builds a product page from a link with the product form only", () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: "Product page" }));
    expect(screen.getByText("starter:link")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Screenshot to page" })).toBeNull();
    expect(screen.getByTestId("where")).toHaveTextContent("?mode=product");
    expect(screen.getByRole("link", { name: "your launches" })).toHaveAttribute("href", "/dashboard/launch");
  });

  it("clones a full store with the mirror form only", () => {
    show();
    fireEvent.click(screen.getByRole("button", { name: "Full store clone" }));
    expect(screen.getByText("starter:mirror")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Full store clone" })).toHaveAttribute("aria-pressed", "true");
  });

  it("opens straight on a tab from the address, and keeps the open page when switching back", () => {
    show("/dashboard/page-builder?mode=store&id=abc");
    expect(screen.getByText("starter:mirror")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Landing page" }));
    expect(screen.getByTestId("where")).toHaveTextContent("?id=abc");
    expect(screen.getByRole("heading", { name: "Screenshot to page" })).toBeInTheDocument();
  });

  it("ignores an unknown mode", () => {
    show("/dashboard/page-builder?mode=nope");
    expect(screen.getByRole("heading", { name: "Screenshot to page" })).toBeInTheDocument();
  });
});
