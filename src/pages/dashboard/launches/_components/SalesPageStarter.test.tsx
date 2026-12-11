import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import SalesPageStarter from "./SalesPageStarter.tsx";

const importLink = vi.fn(async (_: unknown) => ({ productId: "p1", title: "Bag", imageUrl: "", url: "https://meebag.com/products/bag" }));
const write = vi.fn(async (_: unknown) => ({ id: "pg1" }));
vi.mock("convex/react", async () => {
  const { getFunctionName } = await import("convex/server");
  return {
    useQuery: () => ({ limit: 200, used: 1 }),
    useMutation: () => vi.fn(),
    useAction: (ref: unknown) => ({ "productImport:importLink": importLink, "screenPagesAi:write": write } as Record<string, unknown>)[getFunctionName(ref as never)] ?? vi.fn(),
  };
});

describe("Sales page from a link", () => {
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
