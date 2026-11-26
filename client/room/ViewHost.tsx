// Chooses between the room and the flat view (design 12.6; Req 11.13, 11.14). The choice is remembered.
// Store, pipeline and stream live above this component, so a switch never remounts them.
import { useCallback, useMemo, useState } from "react";
import { ProvenanceProvider, type PanelData } from "../panels";
import type { WaitingId } from "./KiroDialogue";
import { ControlBar, type BarActions, type ViewName } from "./ControlBar";
import { REASON_QUIP, REASON_TEXT, loadScene, type FallbackReason } from "./capability";
import { FlatView } from "./FlatView";
import { RoomView } from "./RoomView";
import { ROOM_CSS } from "./slots";
import type { CameraView } from "./shots";
import { roomViewModel } from "./viewModel";

export const VIEW_KEY = "ghost-scribe.view";
export const NIGHT_KEY = "ghost-scribe.night";
export type { ViewName };

export function readView(storage: Pick<Storage, "getItem"> | undefined = safeStorage()): ViewName {
  try {
    return storage?.getItem(VIEW_KEY) === "flat" ? "flat" : "room"; // default is the room
  } catch {
    return "room";
  }
}

function safeStorage(): Storage | undefined {
  try {
    return typeof localStorage === "undefined" ? undefined : localStorage;
  } catch {
    return undefined;
  }
}

export interface ViewHostProps extends PanelData, Omit<BarActions, "onBegin"> {
  connection?: string;
  /** Test seam: replaces the dynamic scene import. */
  load?: typeof loadScene;
  /** The visitor walked into the villa: the check-in stage moves inside (Req 12.2). */
  onEnterClinic?: () => void;
  /** Kiro's dialogue (Claude Code): picking a waiting patient, and beginning their recorded visit. */
  onPatientChosen?: (id: WaitingId) => void;
  chosenPatient?: WaitingId;
  onBeginChosen?: () => void;
}

export function ViewHost({ connection = "Connection: demo, no live audio", load, onBegin, onEnd, onSwap, onLobby, onEnterClinic, onPatientChosen, chosenPatient, onBeginChosen, ...data }: ViewHostProps) {
  const { visit, warnings, partial } = data;
  const [chosen, setChosen] = useState<ViewName>(() => readView());
  const [notice, setNotice] = useState<string>();
  const [noticeQuip, setNoticeQuip] = useState<string>();
  // Low frame rate only offers the flat view (Req 11.16); the other reasons switch to it.
  const [offerFlat, setOfferFlat] = useState(false);
  // A fallback shows the flat view without overwriting the doctor's stored choice.
  const [fellBack, setFellBack] = useState(false);
  const view: ViewName = fellBack ? "flat" : chosen;
  // The camera view is UI state here, not visit state: it never reaches the store or the model.
  // Day or night in the 3D scene (Sena, 26 Nov): scene only, remembered for this browser.
  const [night, setNight] = useState<boolean>(() => {
    try {
      return safeStorage()?.getItem(NIGHT_KEY) === "1";
    } catch {
      return false;
    }
  });
  const toggleNight = () =>
    setNight((n) => {
      try {
        safeStorage()?.setItem(NIGHT_KEY, n ? "0" : "1");
      } catch {
        /* storage unavailable: the choice lasts for this page only */
      }
      return !n;
    });
  const [cameraRequest, setCameraRequest] = useState<{ view: CameraView | "enter" | "outside" | "overview"; id: number }>();

  const model = useMemo(() => roomViewModel({ visit, warnings, ...(partial ? { partial } : {}) }), [visit, warnings, partial]);

  const onFallback = useCallback((reason: FallbackReason) => {
    setNotice(REASON_TEXT[reason]);
    setNoticeQuip(REASON_QUIP[reason]);
    if (reason === "low-fps") setOfferFlat(true);
    else setFellBack(true);
  }, []);

  const choose = (next: ViewName) => {
    setChosen(next);
    setFellBack(false);
    setOfferFlat(false);
    setNotice(undefined);
    try {
      safeStorage()?.setItem(VIEW_KEY, next);
    } catch {
      /* storage unavailable: the choice lasts for this page only */
    }
  };

  return (
    <ProvenanceProvider>
    <div className="gs-page">
      <style>{ROOM_CSS}</style>
      <ControlBar
        state={visit.state}
        {...(data.checkIn ? { stage: data.checkIn.state.stage } : {})}
        view={view}
        onToggleView={() => choose(view === "room" ? "flat" : "room")}
        connection={connection}
        onCameraView={(next) => setCameraRequest((r) => ({ view: next, id: (r?.id ?? 0) + 1 }))}
        night={night}
        onToggleNight={toggleNight}
        {...{ onBegin, onEnd, onSwap, onLobby }}
      />
      {notice && (
        <div className="gs-notice">
          <span role="status">
            {noticeQuip && <span className="gs-quip" style={{ display: "block", fontStyle: "italic", opacity: 0.85 }}>{noticeQuip}</span>}
            {notice}
          </span>
          {offerFlat && view === "room" && (
            <>
              {" "}
              <button type="button" onClick={() => choose("flat")}>
                Use flat view
              </button>{" "}
              <button
                type="button"
                onClick={() => {
                  setOfferFlat(false);
                  setNotice(undefined);
                }}
              >
                Keep 3D view
              </button>
            </>
          )}
        </div>
      )}
      {view === "flat" ? (
        <FlatView {...data} onBegin={onBegin} />
      ) : (
        <RoomView {...data} onBegin={onBegin} model={model} night={night} onFallback={onFallback} {...(cameraRequest ? { cameraRequest } : {})} {...(load ? { load } : {})} {...(onEnterClinic ? { onEnterClinic } : {})} {...(onPatientChosen ? { onPatientChosen } : {})} {...(chosenPatient ? { chosenPatient } : {})} {...(onBeginChosen ? { onBeginChosen } : {})} />
      )}
    </div>
    </ProvenanceProvider>
  );
}
