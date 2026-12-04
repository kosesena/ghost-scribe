// Fixed 2D control bar (design 12.1, 12.5; Req 11.10, 11.18, 10.7, 10.8, 8.6). Plain HTML, outside the
// 3D layers, so every control stays reachable in every shot and in the flat view.
import { useRef } from "react";
import type { Visit } from "../../shared/schema";
import type { CameraView } from "./shots";

export type ViewName = "room" | "flat";

export interface BarActions {
  onBegin?: () => void;
  onEnd?: () => void;
  onSwap?: () => void;
  /** Back to the lobby after the visit has ended or been signed. */
  onLobby?: () => void;
}

export interface ControlBarProps extends BarActions {
  state: Visit["state"];
  /** Check-in stage. Begin is hidden while `outside` (Req 12.2); omit for no gating. */
  stage?: "outside" | "inside";
  view: ViewName;
  onToggleView: () => void;
  connection: string;
  /** Camera view buttons (room view only). Omit to hide them. */
  onCameraView?: (view: CameraView | "enter" | "outside" | "overview") => void;
  /** Day or night in the 3D scene (room view only). Omit to hide the switch. */
  night?: boolean;
  onToggleNight?: () => void;
}

const VIEW_LABELS: readonly { view: CameraView; label: string }[] = [
  { view: "live", label: "Live" },
  { view: "doctor", label: "Doctor's view" },
  { view: "door", label: "From the door" },
  { view: "corner", label: "Exam corner" },
];

export function ControlBar({ state, stage, view, onToggleView, connection, onCameraView, night, onToggleNight, onBegin, onEnd, onSwap, onLobby }: ControlBarProps) {
  const live = state === "listening";
  // Less text in the bar (Sena, 24 Nov: "the top menu is bad, too many words"): the visit controls stay in
  // the bar; going outside or in, the overview, the four camera views and the flat view live in one View
  // menu. A choice closes the menu.
  const menu = useRef<HTMLDetailsElement>(null);
  const pick = (fn: () => void) => () => {
    fn();
    if (menu.current) menu.current.open = false;
  };
  return (
    <header className="gs-bar">
      <h1>Ghost Scribe</h1>
      <span className="gs-tag">Demo</span>
      {/* Only the controls that do something now (Sena, 4 Dec: "this navbar is bad: demo, begin, end visit..."). */}
      <div role="group" aria-label="Visit controls" className="gs-visit">
        {stage !== "outside" && !live && state !== "ended" && onBegin && (
          <button type="button" className="gs-primary" onClick={onBegin}>
            Begin
          </button>
        )}
        {live && onEnd && (
          <button type="button" className="gs-primary" onClick={onEnd}>
            End visit
          </button>
        )}
        {live && onSwap && (
          <button type="button" onClick={onSwap}>
            Swap speakers
          </button>
        )}
        {state !== "idle" && !live && onLobby && (
          <button type="button" onClick={onLobby}>
            Back to lobby
          </button>
        )}
      </div>
      <span className="gs-grow" />
      <details className="gs-menu" ref={menu}>
        <summary>View</summary>
        <div className="gs-menu-panel">
          {view === "room" && onCameraView && (
            <div role="group" aria-label="Villa">
              {state === "idle" && <button type="button" onClick={pick(() => onCameraView("outside"))}>Outside</button>}
              {state === "idle" && <button type="button" onClick={pick(() => onCameraView("enter"))}>Enter the clinic</button>}
              <button type="button" onClick={pick(() => onCameraView("overview"))}>Overview</button>
            </div>
          )}
          {view === "room" && onCameraView && (
            <div role="group" aria-label="Camera view">
              {VIEW_LABELS.map(({ view: v, label }) => (
                <button key={v} type="button" onClick={pick(() => onCameraView(v))}>
                  {label}
                </button>
              ))}
            </div>
          )}
          <div role="group" aria-label="View">
            {view === "room" && onToggleNight && (
              <button type="button" aria-pressed={!!night} onClick={pick(onToggleNight)}>
                {night ? "Day mode" : "Night mode"}
              </button>
            )}
            <button type="button" onClick={pick(onToggleView)}>
              {view === "room" ? "Switch to flat view" : "Switch to room view"}
            </button>
          </div>
        </div>
      </details>
      {live && (
        <span className="gs-status" title={connection}>
          <span className="gs-dot" aria-hidden="true" />
          {connection}
        </span>
      )}
      <span className="gs-note">Synthetic data only. Not for clinical use.</span>
    </header>
  );
}
