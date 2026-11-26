import { DEMOS } from "../../shared/demo";
import { CheckIn } from "./CheckIn";
import { PatientProfileCard } from "./PatientProfileCard";
import type { PanelData } from "./types";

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

export function DemoPicker({ visit, demoPicker, recordedDemo }: PanelData) {
  if (visit.state !== "idle") return null;
  const picker = demoPicker;
  return (
    <section aria-label="Demo visits" className="panel panel-demo">
      <h2>Demo visits</h2>
      <fieldset>
        <legend>{recordedDemo ? "Recorded visit" : "Audio for Begin"}</legend>
        {!recordedDemo && (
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
        )}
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
      {picker && !recordedDemo && (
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
      <CheckIn {...props} />
      <DemoPicker {...props} />
      {props.onBegin && props.checkIn?.state.stage !== "outside" && (
        <button type="button" onClick={props.onBegin}>
          Begin visit
        </button>
      )}
    </>
  );
}
