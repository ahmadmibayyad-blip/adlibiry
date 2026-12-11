// Which AI writes a user's pages and stores (Launch and Builder, set on the Launch site): Claude (the default) or Kimi.

export type AiProvider = "claude" | "kimi";
export const AI_PROVIDERS: AiProvider[] = ["claude", "kimi"];

export const isAiProvider = (v: unknown): v is AiProvider => v === "claude" || v === "kimi";

/** A user's provider: Kimi only when they picked it, Claude otherwise. */
export const providerOf = (user: { aiModel?: string } | null | undefined): AiProvider => (user?.aiModel === "kimi" ? "kimi" : "claude");
