// Check-in at reception (Req 12.3, 12.4, 12.5, 12.10, 10.6). One component for both views. Plain buttons and a
// polite status line: no camera, file input or OCR. The synthetic cards are listed and picked by label.
import { buildGreeting } from "../../shared/checkin";
import type { PanelData } from "./types";

export const OUTSIDE_LINE = "Kiro is waiting inside. Enter the clinic to check in.";

/** Kiro's line for a check-in state: the greeting inside, the invitation outside. */
export function kiroLineFor(state: NonNullable<PanelData["checkIn"]>["state"]): string {
  return state.stage === "outside" ? OUTSIDE_LINE : buildGreeting(state);
}

export function CheckIn({ visit, checkIn, records }: PanelData) {
  if (!checkIn || visit.state !== "idle") return null;
  const { state, cards, cardsError } = checkIn;
  const inside = state.stage === "inside";
  const result = state.result;
  // "Which patient?": the listed candidates, or every record when nothing matched (Req 12.8).
  const choice = result?.kind === "ambiguous" ? result.candidates : result?.kind === "none" ? (records ?? []) : [];
  return (
    <section aria-label="Check-in" className="panel panel-checkin">
      <h2>Check-in</h2>
      <p role="status" aria-live="polite" className="checkin-line">
        {kiroLineFor(state)}
      </p>
      {!inside && (
        <button type="button" disabled={!checkIn.onEnter} onClick={checkIn.onEnter}>
          Enter the clinic
        </button>
      )}
      {inside && !state.scanning && cards.length > 0 && !cardsError && (
        <button type="button" disabled={!checkIn.onOpenScan} onClick={checkIn.onOpenScan}>
          Scan ID card
        </button>
      )}
      {inside && cardsError && <p>ID cards are not available. You can still begin the visit.</p>}
      {inside && state.scanning && (
        <ul aria-label="ID cards" style={{ listStyle: "none", padding: 0 }}>
          {cards.map((c) => (
            <li key={c.idNumber}>
              <button type="button" disabled={!checkIn.onScanCard} onClick={() => checkIn.onScanCard?.(c)}>
                {c.label}
              </button>
            </li>
          ))}
        </ul>
      )}
      {inside && choice.length > 0 && (
        <fieldset>
          <legend>Which patient?</legend>
          {choice.map((r) => (
            <button key={r.id} type="button" disabled={!checkIn.onChoose} onClick={() => checkIn.onChoose?.(r.id)}>
              {r.fullName}
            </button>
          ))}
        </fieldset>
      )}
      {inside && (result !== undefined || state.checkedIn !== undefined) && (
        <button type="button" disabled={!checkIn.onNotThisPatient} onClick={checkIn.onNotThisPatient}>
          Not this patient
        </button>
      )}
    </section>
  );
}
