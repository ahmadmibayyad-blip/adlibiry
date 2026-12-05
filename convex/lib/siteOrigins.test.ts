import { afterEach, describe, expect, it, vi } from "vitest";
import { allowedOrigin, clonerUrl, resolveRedirect, shopifyReturnUrl } from "./siteOrigins";

const SITE = "https://adspypro.net";
const CLONER = "https://clone.adspypro.net";

afterEach(() => vi.unstubAllEnvs());

describe("site origins", () => {
  it("uses CLONER_URL, else clone.adspypro.net, without a trailing slash", () => {
    expect(clonerUrl()).toBe("https://clone.adspypro.net");
    vi.stubEnv("CLONER_URL", "https://builder.example/");
    expect(clonerUrl()).toBe("https://builder.example");
  });

  it("trusts only the main site and the cloner site", () => {
    expect(allowedOrigin("https://clone.adspypro.net", SITE, CLONER)).toBe(CLONER);
    expect(allowedOrigin("https://adspypro.net/path?x=1", SITE, CLONER)).toBe(SITE);
    expect(allowedOrigin("https://clone.adspypro.net.evil.com", SITE, CLONER)).toBeUndefined();
    expect(allowedOrigin("https://evil.com", SITE, CLONER)).toBeUndefined();
    expect(allowedOrigin("not a url", SITE, CLONER)).toBeUndefined();
    expect(allowedOrigin(undefined, SITE, CLONER)).toBeUndefined();
  });

  it("lets Google sign-in return to a path on the main site or any page of either site", () => {
    expect(resolveRedirect("/dashboard", SITE, CLONER)).toBe("https://adspypro.net/dashboard");
    expect(resolveRedirect("?x=1", SITE, CLONER)).toBe("https://adspypro.net?x=1");
    expect(resolveRedirect("https://clone.adspypro.net/launch", SITE, CLONER)).toBe("https://clone.adspypro.net/launch");
    expect(resolveRedirect("https://adspypro.net/dashboard", SITE, CLONER)).toBe("https://adspypro.net/dashboard");
  });

  it("refuses redirects to other sites, including protocol-relative and look-alike hosts", () => {
    for (const bad of ["//evil.com", "/\\evil.com", "https://evil.com/launch", "https://clone.adspypro.net.evil.com/", "javascript:alert(1)", "evil.com"]) {
      expect(() => resolveRedirect(bad, SITE, CLONER), bad).toThrow();
    }
  });

  it("ends a Shopify install on the Launch page of the site it started on", () => {
    expect(shopifyReturnUrl("https://clone.adspypro.net", SITE, CLONER)).toBe("https://clone.adspypro.net/launch/shopify-callback");
    expect(shopifyReturnUrl("https://adspypro.net", SITE, CLONER)).toBe("https://adspypro.net/dashboard/launch/shopify-callback");
    expect(shopifyReturnUrl(undefined, SITE, CLONER)).toBe("https://adspypro.net/dashboard/launch/shopify-callback");
    expect(shopifyReturnUrl("https://evil.com", SITE, CLONER)).toBe("https://adspypro.net/dashboard/launch/shopify-callback");
  });
});
