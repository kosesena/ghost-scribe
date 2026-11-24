// Chooses between the room and the flat view (design 12.6; Req 11.13, 11.14). The choice is remembered.
// Store, pipeline and stream live above this component, so a switch never remounts them.
import { useCallback, useMemo, useState } from "react";
import type { PanelData } from "../panels/placeholders";
import { REASON_TEXT, type FallbackReason } from "./capability";
import { FlatView } from "./FlatView";
import { RoomView } from "./RoomView";
import { roomViewModel, type PartialTurn } from "./viewModel";

export const VIEW_KEY = "ghost-scribe.view";
export type ViewName = "room" | "flat";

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

export interface ViewHostProps extends PanelData {
  partial?: PartialTurn;
}

export function ViewHost({ visit, warnings, partial }: ViewHostProps) {
  const [chosen, setChosen] = useState<ViewName>(() => readView());
  const [notice, setNotice] = useState<string>();
  // A fallback shows the flat view without overwriting the doctor's stored choice.
  const [fellBack, setFellBack] = useState(false);
  const view: ViewName = fellBack ? "flat" : chosen;

  const model = useMemo(() => roomViewModel({ visit, warnings, ...(partial ? { partial } : {}) }), [visit, warnings, partial]);

  const onFallback = useCallback((reason: FallbackReason) => {
    setFellBack(true);
    setNotice(REASON_TEXT[reason]);
  }, []);

  const choose = (next: ViewName) => {
    setChosen(next);
    setFellBack(false);
    setNotice(undefined);
    try {
      safeStorage()?.setItem(VIEW_KEY, next);
    } catch {
      /* storage unavailable: the choice lasts for this page only */
    }
  };

  return (
    <div>
      <div role="group" aria-label="View">
        <button type="button" onClick={() => choose(view === "room" ? "flat" : "room")}>
          {view === "room" ? "Switch to flat view" : "Switch to room view"}
        </button>
        {notice && <span role="status"> {notice}</span>}
      </div>
      {view === "flat" ? (
        <FlatView visit={visit} warnings={warnings} />
      ) : (
        <RoomView visit={visit} warnings={warnings} model={model} onFallback={onFallback} />
      )}
    </div>
  );
}
