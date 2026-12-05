import { describe, expect, it } from "vitest";
import { CLONER_HOST, isClonerHost, mainUrl } from "./cloner.ts";

const memory = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};

describe("cloner site", () => {
  it("is the cloner site on its own host only", () => {
    expect(isClonerHost({ hostname: CLONER_HOST, search: "" }, memory())).toBe(true);
    expect(isClonerHost({ hostname: "adspypro.net", search: "" }, memory())).toBe(false);
    expect(isClonerHost({ hostname: "www.adspypro.net", search: "?shell=cloner" }, memory())).toBe(false);
  });

  it("can be tried on localhost with ?shell=cloner, remembered for the tab", () => {
    const store = memory();
    expect(isClonerHost({ hostname: "localhost", search: "" }, store)).toBe(false);
    expect(isClonerHost({ hostname: "localhost", search: "?shell=cloner" }, store)).toBe(true);
    expect(isClonerHost({ hostname: "localhost", search: "" }, store)).toBe(true);
    expect(isClonerHost({ hostname: "localhost", search: "?shell=main" }, store)).toBe(false);
    expect(isClonerHost({ hostname: "localhost", search: "" }, store)).toBe(false);
  });

  it("builds links to the main site", () => {
    expect(mainUrl("/dashboard/products/1?x=2")).toBe("https://adspypro.net/dashboard/products/1?x=2");
    expect(mainUrl("dashboard")).toBe("https://adspypro.net/dashboard");
  });
});
