import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import AiModelPicker from "./AiModelPicker.tsx";

const set = vi.fn(async (_: unknown) => undefined);
const state = { mine: { model: "claude", kimiAvailable: true } as { model: string; kimiAvailable: boolean } | null };
vi.mock("convex/react", () => ({ useQuery: () => state.mine, useMutation: () => set }));

describe("AI model picker", () => {
  it("saves the model the user picks", async () => {
    state.mine = { model: "claude", kimiAvailable: true };
    render(<AiModelPicker />);
    expect(screen.getByLabelText("AI model")).toHaveValue("claude");
    fireEvent.change(screen.getByLabelText("AI model"), { target: { value: "kimi" } });
    await waitFor(() => expect(set).toHaveBeenCalledWith({ model: "kimi" }));
  });

  it("keeps Kimi off the list when it isn't set up", () => {
    state.mine = { model: "claude", kimiAvailable: false };
    render(<AiModelPicker />);
    expect(screen.getByRole("option", { name: "Kimi (not set up)" })).toBeDisabled();
  });

  it("shows nothing before the user is known", () => {
    state.mine = null;
    const { container } = render(<AiModelPicker />);
    expect(container).toBeEmptyDOMElement();
  });
});
