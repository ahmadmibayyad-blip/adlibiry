import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import SalesPageStarter from "./SalesPageStarter.tsx";

const importLink = vi.fn(async (_: unknown) => ({ productId: "p1", title: "Bag", imageUrl: "", url: "https://meebag.com/products/bag" }));
const write = vi.fn(async (_: unknown) => ({ id: "pg1" }));
vi.mock("convex/react", async () => {
  const { getFunctionName } = await import("convex/server");
  return {
    useQuery: (ref: unknown, args: unknown) => {
      if (args === "skip") return undefined;
      const name = getFunctionName(ref as never);
      if (name === "templateSamples:ids") return ["proof-listicle"];
      if (name === "templateSamples:get") return { html: "<h1>Example</h1>", credits: [] };
      return { limit: 200, used: 1 };
    },
    useMutation: () => vi.fn(),
    useAction: (ref: unknown) => ({ "productImport:importLink": importLink, "screenPagesAi:write": write } as Record<string, unknown>)[getFunctionName(ref as never)] ?? vi.fn(),
  };
});

describe("Sales page from a link", () => {
  it("shows how a template looks and picks it from there", () => {
    render(
      <MemoryRouter>
        <SalesPageStarter />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole("button", { name: /Start from a template/ }));
    fireEvent.click(screen.getByRole("button", { name: "See how Proof listicle looks" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    // The template has a real example: shown first, with the layout one click away.
    expect(screen.getByTitle("Example of the Proof listicle template")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Layout" }));
    expect(screen.getAllByRole("img", { name: /Layout of the Proof listicle template/ }).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "Use this template" }));
    expect(screen.getByRole("button", { name: /Template: Proof listicle/ })).toBeInTheDocument();
  });

  it("writes the page from a link that was typed but not added with the Add button", async () => {
    render(
      <MemoryRouter>
        <SalesPageStarter />
      </MemoryRouter>,
    );
    const button = screen.getByRole("button", { name: /^Write the/ });
    expect(button).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Product link"), { target: { value: "https://meebag.com/products/bag" } });
    expect(button).toBeEnabled();
    fireEvent.click(button);
    await waitFor(() => expect(write).toHaveBeenCalledWith(expect.objectContaining({ productIds: ["p1"] })));
    expect(importLink).toHaveBeenCalledWith({ url: "https://meebag.com/products/bag" });
  });
});
