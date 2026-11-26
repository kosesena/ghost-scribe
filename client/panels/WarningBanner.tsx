import { useEffect, useRef, useState } from "react";
import type { Warning } from "../../shared/schema";
import { formatCaught } from "../../shared/visit";
import type { PanelData } from "./types";

export const NEW_MARK_MS = 5000;
/** The static hosted demo has no LLM round trip, so a measured catch time would read 0.0 s: say what it is. */
const STATIC_DEMO = typeof import.meta !== "undefined" && import.meta.env?.VITE_STATIC_DEMO === "1";

const SEVERITY = {
  high: { label: "High", icon: "▲", color: "#9b1c1c" },
  moderate: { label: "Moderate", icon: "◆", color: "#8a5a00" },
} as const;

/** Ids of warnings first seen by this banner, each marked "New" for 5 seconds (Req 6.10). */
function useNewMarks(warnings: readonly Warning[]): ReadonlySet<string> {
  const seen = useRef(new Set<string>());
  const [fresh, setFresh] = useState<ReadonlySet<string>>(() => {
    const ids = new Set(warnings.filter((w) => !w.acknowledgedAt).map((w) => w.id));
    for (const w of warnings) seen.current.add(w.id);
    return ids;
  });
  const key = warnings.map((w) => w.id).join("|");
  useEffect(() => {
    const added = warnings.filter((w) => !seen.current.has(w.id) && !w.acknowledgedAt).map((w) => w.id);
    for (const w of warnings) seen.current.add(w.id);
    if (added.length) setFresh((f) => new Set([...f, ...added]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  useEffect(() => {
    if (fresh.size === 0) return;
    const t = setTimeout(() => setFresh(new Set()), NEW_MARK_MS);
    return () => clearTimeout(t);
  }, [fresh]);
  return fresh;
}

/**
 * Warnings come only from the rule table, derived by the store, so one that loses its cause is no longer in
 * `warnings` and disappears here (Req 6.9). Severity shows as an icon shape, a colour and a word (Req 10.5).
 */
export function WarningBanner({ warnings, onAcknowledge }: Pick<PanelData, "warnings" | "onAcknowledge">) {
  const fresh = useNewMarks(warnings);
  return (
    <section aria-label="Warnings" className="panel panel-warning">
      {/* The alert holds only the warning text, so acknowledging does not announce it again. */}
      <div role="alert" aria-label="Medication warnings">
        {warnings.map((w) => {
          const s = SEVERITY[w.severity];
          return (
            <p key={w.id} data-severity={w.severity} data-new={fresh.has(w.id) ? "true" : undefined}>
              <span aria-hidden="true" style={{ color: s.color }}>{s.icon} </span>
              <strong style={{ color: s.color }}>{s.label}:</strong> {w.drugs.join(" + ")}. {w.risk}.
              {w.caughtAfterMs !== undefined && <span data-caught=""> {STATIC_DEMO ? "flagged as the words ended (recorded demo)" : formatCaught(w.caughtAfterMs)}.</span>}
              {fresh.has(w.id) && <mark> New</mark>}
            </p>
          );
        })}
      </div>
      {warnings.map((w) =>
        w.acknowledgedAt ? (
          <p key={w.id}>Acknowledged: {w.drugs.join(" + ")}.</p>
        ) : (
          onAcknowledge && (
            <button key={w.id} type="button" onClick={() => onAcknowledge(w.id)}>
              Acknowledge {w.drugs.join(" + ")}
            </button>
          )
        ),
      )}
    </section>
  );
}
