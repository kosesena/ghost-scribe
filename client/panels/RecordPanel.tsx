import { useState } from "react";
import type { PatientRecord } from "../../shared/schema";
import type { PanelData } from "./types";

/**
 * Read-only record (Req 3.9). The four paragraphs keep their order because the room styles them by position.
 * The choice and the change control sit after them, in non-paragraph elements.
 */
export function RecordPanel({ visit, choices, records, onChooseRecord }: PanelData) {
  const r = visit.record;
  const [changing, setChanging] = useState(false);
  const live = visit.state === "listening" || visit.state === "ended";
  const pick = (id: string) => {
    setChanging(false);
    onChooseRecord?.(id);
  };
  const list = (title: string, items: readonly PatientRecord[]) => (
    <div role="group" aria-label={title}>
      {items.map((p) => (
        <button key={p.id} type="button" onClick={() => pick(p.id)}>
          {p.fullName}, {p.age}
        </button>
      ))}
    </div>
  );
  return (
    <section aria-label="Patient record" className="panel panel-record">
      <h2>Patient record</h2>
      {r ? (
        <>
          <p>{r.fullName}, {r.age}. Synthetic demo data.</p>
          <p>Conditions: {r.conditions.join(", ")}</p>
          <p>Medications: {r.medications.map((m) => `${m.name} ${m.dose}`).join(", ")}</p>
          <p>Allergies: {r.allergies.map((a) => `${a.substance} (${a.reaction})`).join(", ")}</p>
        </>
      ) : (
        <p>No patient selected.</p>
      )}
      {live && !r && choices && choices.length > 0 && onChooseRecord && (
        <fieldset>
          <legend>Which patient?</legend>
          {list("Which patient?", choices)}
        </fieldset>
      )}
      {live && onChooseRecord && records && records.length > 0 && (
        <div>
          {changing ? (
            <fieldset>
              <legend>{r ? "Change patient" : "Choose patient"}</legend>
              {list("Patients", records.filter((p) => p.id !== r?.id))}
              <button type="button" onClick={() => setChanging(false)}>
                Cancel
              </button>
            </fieldset>
          ) : (
            <button type="button" onClick={() => setChanging(true)}>
              {r ? "Change patient" : "Choose patient"}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
