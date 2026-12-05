import { createRoot } from "react-dom/client";
import { isClonerHost } from "./lib/cloner.ts";

const root = document.getElementById("root")!;
// The main app, or the separate Launch + Page Builder site on its own host (lib/cloner.ts). Only the one that is used downloads.
const start = async () => {
  const { default: Root } = await (isClonerHost() ? import("./ClonerApp.tsx") : import("./App.tsx"));
  createRoot(root).render(<Root />);
};
// The home page arrives with its first screen already in the HTML (api/landing.ts). Starting React
// straight away keeps the browser busy, so nothing shows until the app has run: let that HTML paint
// first (the timeout runs after the frame the animation callback belongs to), then start the app.
if (root.firstChild) requestAnimationFrame(() => setTimeout(() => void start(), 0));
else void start();
