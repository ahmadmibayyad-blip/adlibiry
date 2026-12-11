import type { CSSProperties, ReactNode } from "react";
import type { PageTemplate } from "@/convex/lib/pageTemplates.ts";
import { previewOf, type Palette, type PreviewBlock } from "@/convex/lib/templatePreview.ts";

// A drawing of a page template: its sections as blocks in its own colours (convex/lib/templatePreview.ts). A layout sketch:
// the AI writes the real text and chooses the photos for your product.

const line = (p: Palette, w: string, h = 5, color = p.text, opacity = 0.7): CSSProperties => ({ width: w, height: h, background: color, opacity, borderRadius: 99 });
const box = (p: Palette, extra: CSSProperties = {}): CSSProperties => ({ background: p.soft, borderRadius: p.round ? 6 : 1, ...extra });
const photo = (p: Palette, extra: CSSProperties = {}): CSSProperties => ({ background: `linear-gradient(135deg, ${p.soft}, ${p.accent}55)`, borderRadius: p.round ? 6 : 1, ...extra });
const btn = (p: Palette, w = 54): CSSProperties => ({ width: w, height: 12, background: p.accent, borderRadius: p.round ? 99 : 2 });

function Stars({ p }: { p: Palette }) {
  return (
    <div style={{ display: "flex", gap: 2 }}>
      {[0, 1, 2, 3, 4].map((i) => (
        <span key={i} style={{ width: 6, height: 6, background: p.accent2, borderRadius: 1 }} />
      ))}
    </div>
  );
}

function Block({ kind, p }: { kind: PreviewBlock; p: Palette }): ReactNode {
  const pad: CSSProperties = { padding: "12px 14px", display: "grid", gap: 8 };
  switch (kind) {
    case "strip":
      return (
        <div style={{ background: p.accent, height: 14, display: "flex", alignItems: "center", justifyContent: "center", gap: 10 }}>
          {[0, 1, 2].map((i) => (
            <span key={i} style={line(p, "22%", 3, p.dark ? p.text : "#fff", 0.85)} />
          ))}
        </div>
      );
    case "hero":
      return (
        <div style={{ ...pad, gridTemplateColumns: "1.1fr 1fr", alignItems: "center", background: p.soft, padding: "18px 14px" }}>
          <div style={{ display: "grid", gap: 6 }}>
            <span style={line(p, "92%", 8, p.text, 0.9)} />
            <span style={line(p, "70%", 8, p.text, 0.9)} />
            <span style={line(p, "85%", 4)} />
            <span style={btn(p)} />
          </div>
          <div style={photo(p, { height: 70 })} />
        </div>
      );
    case "reasons":
      return (
        <div style={pad}>
          {[0, 1, 2].map((i) => (
            <div key={i} style={{ display: "grid", gridTemplateColumns: i % 2 ? "1fr 34px" : "34px 1fr", gap: 8, alignItems: "center" }}>
              {i % 2 ? null : <div style={photo(p, { height: 34 })} />}
              <div style={{ display: "grid", gap: 4 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
                  <span style={{ width: 11, height: 11, borderRadius: 99, background: p.accent, color: "#fff", fontSize: 7, lineHeight: "11px", textAlign: "center", fontWeight: 700 }}>{i + 1}</span>
                  <span style={line(p, "55%", 5, p.text, 0.9)} />
                </div>
                <span style={line(p, "90%", 3)} />
                <span style={line(p, "70%", 3)} />
              </div>
              {i % 2 ? <div style={photo(p, { height: 34 })} /> : null}
            </div>
          ))}
        </div>
      );
    case "cards":
      return (
        <div style={pad}>
          <span style={line(p, "40%", 6, p.text, 0.9)} />
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6 }}>
            {[0, 1, 2].map((i) => (
              <div key={i} style={box(p, { padding: 6, display: "grid", gap: 4 })}>
                <div style={photo(p, { height: 26 })} />
                <span style={line(p, "80%", 3)} />
                <span style={line(p, "55%", 3)} />
              </div>
            ))}
          </div>
        </div>
      );
    case "tiles":
      return (
        <div style={{ ...pad, gridTemplateColumns: "1fr 1fr" }}>
          {[p.accent, p.accent2, p.soft, p.text].map((c, i) => (
            <div key={i} style={{ background: c, opacity: 0.85, height: 30, borderRadius: p.round ? 6 : 1 }} />
          ))}
        </div>
      );
    case "compare":
      return (
        <div style={pad}>
          <span style={line(p, "45%", 6, p.text, 0.9)} />
          <div style={{ display: "grid", gap: 3 }}>
            {[0, 1, 2, 3].map((i) => (
              <div key={i} style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr 1fr", gap: 4, alignItems: "center", background: i % 2 ? "transparent" : p.soft, padding: "3px 4px", borderRadius: 2 }}>
                <span style={line(p, "70%", 3)} />
                <span style={{ ...line(p, "10px", 6, p.accent, 1), justifySelf: "center" }} />
                <span style={{ ...line(p, "10px", 3, p.text, 0.4), justifySelf: "center" }} />
              </div>
            ))}
          </div>
        </div>
      );
    case "buy":
      return (
        <div style={{ ...pad, gridTemplateColumns: "1fr 1fr", background: p.soft }}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 3 }}>
            <div style={photo(p, { height: 40, gridColumn: "1 / 3" })} />
            <div style={photo(p, { height: 14 })} />
            <div style={photo(p, { height: 14 })} />
          </div>
          <div style={{ display: "grid", gap: 5, alignContent: "start" }}>
            <Stars p={p} />
            <span style={line(p, "85%", 6, p.text, 0.9)} />
            <div style={{ display: "grid", gap: 3 }}>
              {[0, 1, 2].map((i) => (
                <div key={i} style={{ height: 10, border: `1px solid ${i === 1 ? p.accent : p.text + "44"}`, borderRadius: p.round ? 4 : 1, background: i === 1 ? p.accent + "22" : "transparent" }} />
              ))}
            </div>
            <span style={btn(p, 90)} />
          </div>
        </div>
      );
    case "faq":
      return (
        <div style={pad}>
          <span style={line(p, "30%", 6, p.text, 0.9)} />
          {[0, 1, 2, 3].map((i) => (
            <div key={i} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: `1px solid ${p.text}22`, paddingBottom: 4 }}>
              <span style={line(p, `${50 + ((i * 13) % 30)}%`, 4)} />
              <span style={line(p, "7px", 2, p.accent, 1)} />
            </div>
          ))}
        </div>
      );
    case "reviews":
      return (
        <div style={pad}>
          <span style={line(p, "35%", 6, p.text, 0.9)} />
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6 }}>
            {[0, 1, 2].map((i) => (
              <div key={i} style={box(p, { padding: 6, display: "grid", gap: 4 })}>
                <Stars p={p} />
                <span style={line(p, "95%", 3)} />
                <span style={line(p, "75%", 3)} />
              </div>
            ))}
          </div>
        </div>
      );
    case "steps":
      return (
        <div style={{ ...pad, gridTemplateColumns: "repeat(3, 1fr)" }}>
          {[0, 1, 2].map((i) => (
            <div key={i} style={{ display: "grid", gap: 4, justifyItems: "center" }}>
              <span style={{ width: 16, height: 16, borderRadius: 99, background: p.accent, color: "#fff", fontSize: 8, lineHeight: "16px", textAlign: "center", fontWeight: 700 }}>{i + 1}</span>
              <span style={line(p, "80%", 3)} />
              <span style={line(p, "60%", 3)} />
            </div>
          ))}
        </div>
      );
    case "story":
      return (
        <div style={{ ...pad, gridTemplateColumns: "1fr 1fr", alignItems: "center" }}>
          <div style={photo(p, { height: 46 })} />
          <div style={{ display: "grid", gap: 4 }}>
            <span style={line(p, "70%", 5, p.text, 0.9)} />
            <span style={line(p, "95%", 3)} />
            <span style={line(p, "80%", 3)} />
          </div>
        </div>
      );
    case "banner":
      return (
        <div style={{ ...photo(p, { height: 36 }), borderRadius: 0, display: "grid", placeItems: "center" }}>
          <span style={line(p, "45%", 6, p.dark ? p.text : "#fff", 0.9)} />
        </div>
      );
    case "footer":
      return (
        <div style={{ background: p.dark ? "#000" : "#222", padding: "12px 14px", display: "grid", gap: 5 }}>
          <span style={line(p, "35%", 7, "#fff", 0.9)} />
          <span style={line(p, "70%", 3, "#fff", 0.5)} />
          <span style={line(p, "55%", 3, "#fff", 0.5)} />
        </div>
      );
    default:
      return (
        <div style={pad}>
          <span style={line(p, "50%", 6, p.text, 0.9)} />
          <span style={line(p, "92%", 3)} />
          <span style={line(p, "80%", 3)} />
        </div>
      );
  }
}

/** The template drawn 300px wide (a narrower column for the templates that use one); the parent crops or scrolls it. */
export default function TemplatePreview({ template, label = true }: { template: PageTemplate; label?: boolean }) {
  const { palette: p, blocks } = previewOf(template);
  return (
    <div
      role="img"
      aria-label={`Layout of the ${template.name} template: ${template.sections.join(", ")}`}
      style={{ width: 300, background: p.bg, color: p.text, fontFamily: p.serif ? "Georgia, serif" : "system-ui, sans-serif", overflow: "hidden" }}
    >
      <div style={{ width: p.narrow ? 230 : "100%", margin: "0 auto", background: p.bg }}>
        {blocks.map((b, i) => (
          <div key={i} style={{ position: "relative" }}>
            {label && b !== "strip" ? <span style={{ position: "absolute", right: 4, top: 2, fontSize: 7, opacity: 0.35, color: p.text }}>{i + 1}</span> : null}
            <Block kind={b} p={p} />
          </div>
        ))}
      </div>
    </div>
  );
}
