import { useState } from "react";
import { SECTIONS, type Section } from "../../shared/note";
import type { PanelData } from "./types";

const HEADING: Record<Section, string> = { subjective: "Subjective", objective: "Objective", assessment: "Assessment", plan: "Plan" };

/**
 * The note sheet: statements editable until signed (Req 7.13), Try again after a failed draft (7.12), a patient
 * choice when no record is attached (7.17), Sign (7.14), addenda once signed (7.15), and the save error (7.18).
 */
export function NoteEditor({
  visit, noteStatus, noteError, records, onChooseRecord, onTryAgain, onEditStatement, onAddAddendum, onSign, signing, signError,
}: PanelData) {
  const [addendum, setAddendum] = useState("");
  if (visit.state !== "ended" && visit.state !== "signed") return null;
  const note = visit.note;
  const signed = visit.state === "signed";
  const generating = noteStatus === "generating";
  const needsPatient = !visit.record && !signed;
  const canSign = !signed && !generating && !signing && !needsPatient;

  return (
    <section aria-label="Note" className="panel panel-note">
      <h2>Note</h2>
      {note && noteStatus === "ready" && (
        <p className="note-origin">Drafted by the AI from the conversation; each line keeps the sentence it came from. The warnings are written by code, from the rule table.</p>
      )}
      {generating && <p role="status">Writing the note. You can keep reading the transcript and chart.</p>}
      {noteError && !generating && <p role="alert">{noteError}</p>}
      {noteStatus === "chart" && !generating && (
        <p role="status">Recorded demo: this note is built from the chart, with no language model. Edit it, then sign.</p>
      )}
      {noteStatus === "fallback" && !generating && onTryAgain && (
        <button type="button" onClick={onTryAgain}>
          Try again
        </button>
      )}
      {!note && !generating && <p>No note yet.</p>}
      {note &&
        SECTIONS.map((sec) => (
          <div key={sec} role="group" aria-label={HEADING[sec]}>
            <h3>{HEADING[sec]}</h3>
            {note[sec].length === 0 ? (
              <p>{sec === "assessment" ? "Assessment: not stated" : "None"}</p>
            ) : (
              <ul>
                {note[sec].map((st, i) => (
                  <li key={i}>
                    {signed || !onEditStatement ? (
                      st.text
                    ) : (
                      <textarea
                        aria-label={`${HEADING[sec]} statement ${i + 1}`}
                        value={st.text}
                        rows={2}
                        style={{ width: "100%", font: "inherit" }}
                        onChange={(e) => onEditStatement(sec, i, e.target.value)}
                      />
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
      {note && (
        <div role="group" aria-label="Warnings in this visit">
          <h3>Warnings</h3>
          <p className="note-origin">From the rule table, never from the AI.</p>
          {note.warnings.length === 0 ? (
            <p>None</p>
          ) : (
            <ul>
              {note.warnings.map((w) => (
                <li key={w.id}>
                  {w.severity === "high" ? "High" : "Moderate"}: {w.drugs.join(" + ")}. {w.risk}.{" "}
                  {w.acknowledgedAt ? "Acknowledged" : "Not acknowledged"}
                  {w.stillOnPlan === undefined ? "" : w.stillOnPlan ? ", still on the plan" : ", no longer on the plan"}.
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {needsPatient && (
        <fieldset>
          <legend>Choose the patient for this note</legend>
          {onChooseRecord && records && records.length > 0 ? (
            records.map((p) => (
              <button key={p.id} type="button" onClick={() => onChooseRecord(p.id)}>
                {p.fullName}, {p.age}
              </button>
            ))
          ) : (
            <p>No patient records are available.</p>
          )}
        </fieldset>
      )}
      {signError && <p role="alert">{signError}</p>}
      {onSign && (
        <button type="button" className={signed ? "note-signed" : undefined} disabled={!canSign} onClick={onSign}>
          {signed ? <><span aria-hidden="true">✓ </span>Signed</> : signing ? "Saving…" : "Sign note"}
        </button>
      )}
      {signed && note && note.addenda.length > 0 && (
        <div role="group" aria-label="Addenda">
          <h3>Addenda</h3>
          <ul>
            {note.addenda.map((a) => (
              <li key={a.at}>{a.text}</li>
            ))}
          </ul>
        </div>
      )}
      {signed && onAddAddendum && (
        <div>
          <textarea className="note-addendum" aria-label="Addendum text" placeholder="Write an addendum to the signed note…" value={addendum} rows={2} style={{ width: "100%", font: "inherit" }} onChange={(e) => setAddendum(e.target.value)} />
          <button
            type="button"
            disabled={addendum.trim() === ""}
            onClick={() => {
              onAddAddendum(addendum);
              setAddendum("");
            }}
          >
            Add addendum
          </button>
        </div>
      )}
    </section>
  );
}
