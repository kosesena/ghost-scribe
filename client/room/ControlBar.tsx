// Fixed 2D control bar (design 12.1, 12.5; Req 11.10, 11.18, 10.7, 10.8, 8.6). Plain HTML, outside the
// 3D layers, so every control stays reachable in every shot and in the flat view.
import type { Visit } from "../../shared/schema";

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
  view: ViewName;
  onToggleView: () => void;
  connection: string;
}

export function ControlBar({ state, view, onToggleView, connection, onBegin, onEnd, onSwap, onLobby }: ControlBarProps) {
  const live = state === "listening";
  return (
    <header className="gs-bar">
      <h1>Ghost Scribe</h1>
      <span className="gs-tag">Demo</span>
      <div role="group" aria-label="Visit controls" style={{ display: "flex", gap: 8 }}>
        <button type="button" className="gs-primary" disabled={live || state === "ended" || !onBegin} onClick={onBegin}>
          Begin
        </button>
        <button type="button" disabled={!live || !onEnd} onClick={onEnd}>
          End visit
        </button>
        <button type="button" disabled={!live || !onSwap} onClick={onSwap}>
          Swap speakers
        </button>
        <button type="button" disabled={state === "idle" || live || !onLobby} onClick={onLobby}>
          Back to lobby
        </button>
      </div>
      <div role="group" aria-label="View">
        <button type="button" onClick={onToggleView}>
          {view === "room" ? "Switch to flat view" : "Switch to room view"}
        </button>
      </div>
      <span className="gs-grow" />
      <span>{connection}</span>
      <span className="gs-note">Synthetic data only. Not for clinical use.</span>
    </header>
  );
}
