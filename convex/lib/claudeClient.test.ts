import { afterEach, describe, expect, it, vi } from "vitest";
import { claudeClient } from "./claudeClient";
import { providerOf } from "./aiProvider";

describe("claudeClient provider", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("sends the request straight to Kimi when the user picked it, never to Claude", async () => {
    vi.stubEnv("KIMI_API_KEY", "k");
    vi.stubEnv("ANTHROPIC_API_KEY", "a");
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ choices: [{ message: { content: "<html></html>" }, finish_reason: "stop" }] }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const message = await claudeClient("kimi").messages.create({ model: "claude-opus-5-5", max_tokens: 100, messages: [{ role: "user", content: "hi" }] });
    expect(message.content[0]).toMatchObject({ type: "text", text: "<html></html>" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String((fetchMock.mock.calls[0] as unknown[])[0])).toContain("moonshot");
  });

  it("says so when Kimi was picked but isn't set up", () => {
    vi.stubEnv("KIMI_API_KEY", "");
    expect(() => claudeClient("kimi")).toThrow(/KIMI_API_KEY/);
  });

  it("is Claude unless the user picked Kimi", () => {
    expect(providerOf(undefined)).toBe("claude");
    expect(providerOf({})).toBe("claude");
    expect(providerOf({ aiModel: "kimi" })).toBe("kimi");
    expect(providerOf({ aiModel: "nonsense" })).toBe("claude");
  });
});
