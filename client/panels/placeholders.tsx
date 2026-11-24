// PLACEHOLDER PANELS. Minimal read-only stand-ins for the panels of tasks 9.1 to 9.7
// (Transcript, Chart, RecordPanel, WarningBanner, NoteEditor, DemoPicker). They show the fixture's
// text with correct roles and names so the flat and room views have something to host.
// The real panels replace these files; keep the PanelSet props shape when they do.
import type { Visit, Warning } from "../../shared/schema";

export interface PanelData {
  visit: Visit;
  warnings: readonly Warning[];
}

export function Transcript({ visit }: PanelData) {
  return (
    <section aria-label="Transcript" className="panel panel-transcript">
      <h2>Transcript</h2>
      {visit.turns.length === 0 ? (
        <p>No conversation yet.</p>
      ) : (
        <ol>
          {visit.turns.map((t) => (
            <li key={t.id}>
              <strong>{t.speaker === "doctor" ? "Doctor" : "Patient"}:</strong> {t.text}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

export function Chart({ visit }: PanelData) {
  const c = visit.chart;
  return (
    <section aria-label="Chart" className="panel panel-chart">
      <h2>Chart</h2>
      <p>Chief complaint: {c.chiefComplaint?.text ?? "none yet"}</p>
      <ul aria-label="Symptoms">{c.symptoms.map((s) => <li key={s.name}>{s.name}{s.duration ? `, ${s.duration}` : ""}</li>)}</ul>
      <ul aria-label="Vitals">{c.vitals.map((v) => <li key={v.kind}>{v.kind}: {v.value}</li>)}</ul>
      <ul aria-label="Medications">{c.medications.map((m) => <li key={m.name}>{m.name}{m.dose ? ` ${m.dose}` : ""} ({m.status})</li>)}</ul>
    </section>
  );
}

export function RecordPanel({ visit }: PanelData) {
  const r = visit.record;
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
    </section>
  );
}

export function WarningBanner({ warnings }: PanelData) {
  return (
    <section role="alert" aria-label="Medication warnings" className="panel panel-warning">
      {warnings.map((w) => (
        <p key={w.id}>
          <strong>{w.severity === "high" ? "High" : "Moderate"}:</strong> {w.drugs.join(" + ")}. {w.risk}.
        </p>
      ))}
    </section>
  );
}

export function NoteEditor({ visit }: PanelData) {
  if (visit.state !== "ended" && visit.state !== "signed") return null;
  return (
    <section aria-label="Note" className="panel panel-note">
      <h2>Note</h2>
      <p>Note editor placeholder. The generated note appears here ({visit.state}).</p>
    </section>
  );
}

export function DemoPicker({ visit }: PanelData) {
  if (visit.state !== "idle") return null;
  return (
    <section aria-label="Demo visits" className="panel panel-demo">
      <h2>Demo visits</h2>
      <p>Visit 1: Maria Lindqvist (placeholder, not selectable yet).</p>
    </section>
  );
}

/** Panels in DOM reading order (design 12.5): transcript, chart, record, warning, note. */
export function PanelSet(props: PanelData) {
  return (
    <>
      <DemoPicker {...props} />
      <Transcript {...props} />
      <Chart {...props} />
      <RecordPanel {...props} />
      {props.warnings.length > 0 && <WarningBanner {...props} />}
      <NoteEditor {...props} />
    </>
  );
}
