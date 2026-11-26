import { useEffect, useRef } from "react";
import type { Turn } from "../../shared/schema";
import { plainButton, toggle, useProvenance } from "./provenance";
import type { PanelData } from "./types";

const SPEAKER = { doctor: "Doctor", patient: "Patient" } as const;

/** Per-turn extraction status (Req 4.12, 4.5). */
function statusText(t: Turn): string | undefined {
  return t.extraction === "pending" ? "updating" : t.extraction === "failed" ? "not extracted" : undefined;
}

/**
 * Final turns, the partial line, speaker labels and per-turn status. The room hides this panel visually and
 * shows speech as subtitles; the markup stays so screen readers still get it.
 */
export function Transcript({ visit, partial, onSwap }: PanelData) {
  const { selection, select } = useProvenance();
  const root = useRef<HTMLElement>(null);
  const cited = selection?.kind === "item" ? selection.turnIds : [];
  const first = cited[0];

  // Selecting a chart item brings its first source turn into view (Req 5.8).
  useEffect(() => {
    if (!first || !root.current) return;
    const li = Array.from(root.current.querySelectorAll<HTMLElement>("li[data-turn]")).find((e) => e.dataset.turn === first);
    li?.scrollIntoView?.({ block: "nearest" });
  }, [first, selection]);

  return (
    <section ref={root} aria-label="Transcript" className="panel panel-transcript">
      <h2>Transcript</h2>
      {onSwap && (
        <button type="button" onClick={onSwap}>
          Swap Doctor and Patient
        </button>
      )}
      {visit.turns.length === 0 && !partial ? (
        <p>No conversation yet.</p>
      ) : (
        <ol>
          {visit.turns.map((t) => {
            const status = statusText(t);
            const isCited = cited.includes(t.id);
            const isSelected = selection?.kind === "turn" && selection.id === t.id;
            return (
              <li
                key={t.id}
                data-turn={t.id}
                data-cited={isCited ? "true" : undefined}
                style={isCited || isSelected ? { background: "#fff3c4", borderRadius: 4 } : undefined}
              >
                <strong>{SPEAKER[t.speaker]}:</strong>{" "}
                <button
                  type="button"
                  style={plainButton}
                  aria-pressed={isSelected}
                  aria-label={`${SPEAKER[t.speaker]}: ${t.text}. Show chart items from this turn`}
                  onClick={() => select(toggle(selection, { kind: "turn", id: t.id }))}
                >
                  {t.text}
                </button>
                {status && <em data-status={t.extraction}> ({status})</em>}
              </li>
            );
          })}
          {partial && (
            <li key="partial" data-partial="true">
              <strong>{SPEAKER[partial.speaker]}:</strong> <em>{partial.text}</em>
            </li>
          )}
        </ol>
      )}
    </section>
  );
}
