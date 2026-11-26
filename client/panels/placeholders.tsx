// PLACEHOLDER PANELS. Minimal read-only stand-ins for the panels of tasks 9.1 to 9.7
// (Transcript, Chart, RecordPanel, WarningBanner, NoteEditor, DemoPicker). They show the fixture's
// text with correct roles and names so the flat and room views have something to host.
// The real panels replace these files; keep the PanelSet props shape when they do.
import { DEMOS } from "../../shared/demo";
import type { Visit, Warning } from "../../shared/schema";
import { PatientProfileCard } from "./PatientProfileCard";

export interface PanelData {
  visit: Visit;
  warnings: readonly Warning[];
  /** Optional actions. The real panels get these from the store (9.1 to 9.7). */
  onAcknowledge?: (warningId: string) => void;
  onSign?: () => void;
  onBegin?: () => void;
  /** Demo picker wiring (Req 8.2, 8.8). Without it the picker lists the demos but cannot select. */
  demoPicker?: {
    selected: string | undefined;
    onSelect: (id: string | undefined) => void;
    /** "Transcript only" replay of the selected demo: no audio, no AssemblyAI (Req 8.8). */
    onReplay: () => void;
  };
  /** Portrait data URL for the profile card, drawn by the room scene. Never set in the flat view. */
  portraitUrl?: string;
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

/** Profile card for the open record. Gone when the record is detached or the visit is idle (Req 11.22). */
export function ProfileCard({ visit, portraitUrl }: PanelData) {
  const r = visit.record;
  if (!r || visit.state === "idle") return null;
  return (
    <PatientProfileCard
      name={r.fullName}
      age={r.age}
      medications={r.medications.map((m) => `${m.name} ${m.dose}`)}
      allergies={r.allergies.map((a) => `${a.substance} (${a.reaction})`)}
      {...(portraitUrl ? { portraitUrl } : {})}
    />
  );
}

export function WarningBanner({ warnings, onAcknowledge }: PanelData) {
  return (
    <section aria-label="Warnings" className="panel panel-warning">
      {/* The alert holds only the warning text, so acknowledging does not announce it again. */}
      <div role="alert" aria-label="Medication warnings">
        {warnings.map((w) => (
          <p key={w.id}>
            <strong>{w.severity === "high" ? "High" : "Moderate"}:</strong> {w.drugs.join(" + ")}. {w.risk}.
          </p>
        ))}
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

export function NoteEditor({ visit, onSign }: PanelData) {
  if (visit.state !== "ended" && visit.state !== "signed") return null;
  return (
    <section aria-label="Note" className="panel panel-note">
      <h2>Note</h2>
      <p>Note editor placeholder. The generated note appears here ({visit.state}).</p>
      {onSign && (
        <button type="button" disabled={visit.state === "signed"} onClick={onSign}>
          {visit.state === "signed" ? "Signed" : "Sign note"}
        </button>
      )}
    </section>
  );
}

export function DemoPicker({ visit, demoPicker }: PanelData) {
  if (visit.state !== "idle") return null;
  const picker = demoPicker;
  return (
    <section aria-label="Demo visits" className="panel panel-demo">
      <h2>Demo visits</h2>
      <fieldset>
        <legend>Audio for Begin</legend>
        <label>
          <input
            type="radio"
            name="demo-visit"
            checked={picker?.selected === undefined}
            disabled={!picker}
            onChange={() => picker?.onSelect(undefined)}
          />{" "}
          Live microphone
        </label>
        {DEMOS.map((d) => (
          <label key={d.id} style={{ display: "block" }}>
            <input
              type="radio"
              name="demo-visit"
              checked={picker?.selected === d.id}
              disabled={!picker}
              onChange={() => picker?.onSelect(d.id)}
            />{" "}
            {d.title}
          </label>
        ))}
      </fieldset>
      {picker && (
        <button type="button" disabled={picker.selected === undefined} onClick={picker.onReplay}>
          Replay transcript only
        </button>
      )}
    </section>
  );
}

/** Lobby panel on the reception screen: demo picker and Begin (design 12.2). */
export function LobbyPanel(props: PanelData) {
  if (props.visit.state !== "idle") return null;
  return (
    <>
      <p className="lobby-eyebrow">Ghost Scribe Clinic</p>
      <h2>Welcome. I'm Kiro.</h2>
      <p className="lobby-line">Your doctor is expecting you.</p>
      <DemoPicker {...props} />
      {props.onBegin && (
        <button type="button" onClick={props.onBegin}>
          Begin visit
        </button>
      )}
    </>
  );
}

/** Panels in DOM reading order (design 12.5): transcript, chart, record, profile card, warning, note. */
export function PanelSet(props: PanelData) {
  return (
    <>
      <DemoPicker {...props} />
      <Transcript {...props} />
      <Chart {...props} />
      <RecordPanel {...props} />
      <ProfileCard {...props} />
      {props.warnings.length > 0 && <WarningBanner {...props} />}
      <NoteEditor {...props} />
    </>
  );
}
