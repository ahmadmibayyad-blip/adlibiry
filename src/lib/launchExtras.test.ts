import { describe, expect, it, vi } from "vitest";
import { extrasSummary, parseProductLinks, startExtras } from "./launchExtras.ts";

describe("store extras", () => {
  it("starts the extras in order, up to what fits", async () => {
    const start = vi.fn(async (_: string) => undefined);
    const r = await startExtras(["a", "b", "c", "d"], start, 3);
    expect(start.mock.calls.map((c) => c[0])).toEqual(["a", "b", "c"]);
    expect(r).toEqual({ started: 3, skipped: 1, failed: [] });
  });

  it("goes on when one fails, and starts nothing when none fit", async () => {
    const start = vi.fn(async (x: string) => {
      if (x === "b") throw new Error("You've launched 5 products");
    });
    expect(await startExtras(["a", "b", "c"], start, 9)).toEqual({ started: 2, skipped: 0, failed: ["You've launched 5 products"] });
    start.mockClear();
    expect(await startExtras(["a"], start, 0)).toEqual({ started: 0, skipped: 1, failed: [] });
    expect(start).not.toHaveBeenCalled();
    expect(await startExtras([], start, 5)).toEqual({ started: 0, skipped: 0, failed: [] });
  });

  it("says what was added and what was not", () => {
    expect(extrasSummary({ started: 3, skipped: 0, failed: [] })).toEqual({ ok: "3 more products added to the store as product pages", problem: null });
    expect(extrasSummary({ started: 1, skipped: 2, failed: ["No price"] })).toEqual({
      ok: "1 more product added to the store as product page",
      problem: "2 not added: your Pro plan has no launches left for them. 1 couldn't be started (No price)",
    });
    expect(extrasSummary({ started: 0, skipped: 1, failed: [] }).problem).toBe("1 not added: your Pro plan has no launches left for it");
    expect(extrasSummary({ started: 0, skipped: 0, failed: [] })).toEqual({ ok: null, problem: null });
  });

  it("reads product links from a box, one per line, without repeats or junk", () => {
    const text = "https://a.com/products/x\n https://b.com/item/1 ,https://a.com/products/x/\nnot a link\nftp://c.com/x\nhttps://d.com/p\n\n";
    expect(parseProductLinks(text, 9)).toEqual(["https://a.com/products/x", "https://b.com/item/1", "https://d.com/p"]);
    expect(parseProductLinks(text, 2)).toEqual(["https://a.com/products/x", "https://b.com/item/1"]);
    expect(parseProductLinks("", 9)).toEqual([]);
    const many = Array.from({ length: 15 }, (_, i) => `https://s.com/p/${i}`).join("\n");
    expect(parseProductLinks(many, 9)).toHaveLength(9);
  });
});
