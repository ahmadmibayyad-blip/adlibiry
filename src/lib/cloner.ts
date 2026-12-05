// The separate Launch + Page Builder site: the same app and Convex backend, served on its own host (default
// clone.adspypro.net) with its own small shell (src/ClonerApp.tsx). Set VITE_CLONER_HOST to use another host.

export const CLONER_HOST: string = (import.meta.env.VITE_CLONER_HOST as string | undefined)?.trim() || "clone.adspypro.net";
export const MAIN_ORIGIN = "https://adspypro.net";

const DEV_KEY = "adspy-shell";
const LOCAL_HOSTS = ["localhost", "127.0.0.1"];

type Place = Pick<Location, "hostname" | "search">;
type Store = Pick<Storage, "getItem" | "setItem">;

const sessionStore = (): Store | null => {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
};

/**
 * Whether this page is the cloner site: its host, or on localhost `?shell=cloner` (remembered for the tab, `?shell=main` turns
 * it off) so it can be tried without a domain.
 */
export function isClonerHost(place: Place = window.location, store: Store | null = sessionStore()): boolean {
  if (place.hostname === CLONER_HOST) return true;
  if (!LOCAL_HOSTS.includes(place.hostname)) return false;
  const asked = new URLSearchParams(place.search).get("shell");
  try {
    if (asked) store?.setItem(DEV_KEY, asked);
    return (asked ?? store?.getItem(DEV_KEY)) === "cloner";
  } catch {
    return asked === "cloner";
  }
}

/** Where signed-in people land: the Launch page on the cloner site, the dashboard on the main one. */
export const homePath = (): string => (isClonerHost() ? "/launch" : "/dashboard");

/** A page of the main app (the cloner site sends everything it doesn't have there). */
export const mainUrl = (path: string): string => `${MAIN_ORIGIN}${path.startsWith("/") ? path : `/${path}`}`;
