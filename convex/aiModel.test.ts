import { convexTest } from "convex-test";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

async function signedIn() {
  const t = convexTest(schema, modules);
  await t.run(async (ctx) => {
    await ctx.db.insert("users", { tokenIdentifier: "tok1", name: "A" });
  });
  return t.withIdentity({ subject: "tok1|s" });
}

describe("AI model choice", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("starts on Claude and saves Kimi when it is set up", async () => {
    vi.stubEnv("KIMI_API_KEY", "k");
    const me = await signedIn();
    expect(await me.query(api.aiModel.mine, {})).toEqual({ model: "claude", kimiAvailable: true });
    await me.mutation(api.aiModel.set, { model: "kimi" });
    expect((await me.query(api.aiModel.mine, {}))?.model).toBe("kimi");
    await me.mutation(api.aiModel.set, { model: "claude" });
    expect((await me.query(api.aiModel.mine, {}))?.model).toBe("claude");
  });

  it("refuses Kimi when it isn't set up, and anything but the two models", async () => {
    vi.stubEnv("KIMI_API_KEY", "");
    const me = await signedIn();
    expect((await me.query(api.aiModel.mine, {}))?.kimiAvailable).toBe(false);
    await expect(me.mutation(api.aiModel.set, { model: "kimi" })).rejects.toThrow(/KIMI_API_KEY/);
    await expect(me.mutation(api.aiModel.set, { model: "gpt" })).rejects.toThrow(/Claude or Kimi/);
  });
});
