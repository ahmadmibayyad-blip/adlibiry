// The two sites people use: the main app (SITE_URL) and the separate Launch + Page Builder site (CLONER_URL), which
// share this Convex backend and its accounts. Sign-in and the Shopify install send people back to the site they started on.

/** The separate site's address (`CLONER_URL`, default https://clone.adspypro.net). */
export function clonerUrl(): string {
  return (process.env.CLONER_URL?.trim() || "https://clone.adspypro.net").replace(/\/+$/, "");
}

const originOf = (url: string): string | null => {
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
};

/** `origin` when it is the main site or the cloner site, else undefined. Anything else (a look-alike host) is never trusted. */
export function allowedOrigin(origin: string | undefined, site: string, cloner: string): string | undefined {
  const o = origin ? originOf(origin) : null;
  return o && (o === originOf(site) || o === originOf(cloner)) ? o : undefined;
}

/**
 * Where Google sign-in may send the browser back to (Convex Auth's `redirect` callback): a query string or a path on the main
 * site, or any page on the main site or the cloner site. Everything else, including protocol-relative `//host`, is refused.
 */
export function resolveRedirect(redirectTo: string, site: string, cloner: string): string {
  if (redirectTo.startsWith("?") || (redirectTo.startsWith("/") && !redirectTo.startsWith("//") && !redirectTo.startsWith("/\\"))) {
    return `${site.replace(/\/+$/, "")}${redirectTo}`;
  }
  const url = (() => {
    try {
      return new URL(redirectTo);
    } catch {
      return null;
    }
  })();
  if (url && allowedOrigin(url.origin, site, cloner)) return url.toString();
  throw new Error(`Invalid redirectTo ${JSON.stringify(redirectTo)}`);
}

/** Where the Shopify install ends: the Launch page of the site it was started from. */
export function shopifyReturnUrl(origin: string | undefined, site: string, cloner: string): string {
  const o = allowedOrigin(origin, site, cloner);
  const isCloner = !!o && o === originOf(cloner) && o !== originOf(site);
  return isCloner ? `${o}/launch/shopify-callback` : `${site.replace(/\/+$/, "")}/dashboard/launch/shopify-callback`;
}
