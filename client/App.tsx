import { useMemo, useState } from "react";
import type { Speaker } from "../shared/schema";
import { demoVisitAt, type DemoState } from "./room/demoVisit";
import { ViewHost } from "./room/ViewHost";

// PLACEHOLDER: the demo fixture stands in for the store, pipeline and stream (task 9.1 replaces it).
// The control bar actions step the fixture through its states: Begin, End visit, Sign, back to lobby.
const other = (s: Speaker): Speaker => (s === "doctor" ? "patient" : "doctor");

/** Dev aid: `?state=idle|listening|ended|signed` opens the fixture in that state. */
function initialState(): DemoState {
  const q = typeof location === "undefined" ? null : new URLSearchParams(location.search).get("state");
  return q === "idle" || q === "listening" || q === "ended" || q === "signed" ? q : "idle";
}

export function App() {
  const [state, setState] = useState<DemoState>(initialState);
  const [swapped, setSwapped] = useState(false);
  const [acked, setAcked] = useState<Record<string, string>>({});

  const data = useMemo(() => {
    const d = demoVisitAt(state);
    const flip = (s: Speaker): Speaker => (swapped ? other(s) : s);
    const visit = { ...d.visit, turns: d.visit.turns.map((t) => ({ ...t, speaker: flip(t.speaker) })), acknowledgements: acked };
    const warnings = d.warnings.map((w) => (acked[w.id] ? { ...w, acknowledgedAt: acked[w.id] } : w));
    return { visit, warnings, partial: d.partial ? { ...d.partial, speaker: flip(d.partial.speaker) } : undefined };
  }, [state, swapped, acked]);

  return (
    <main>
      <ViewHost
        visit={data.visit}
        warnings={data.warnings}
        {...(data.partial ? { partial: data.partial } : {})}
        onBegin={() => {
          setSwapped(false);
          setAcked({});
          setState("listening"); // the visit starts at once; the camera move only follows (Req 11.6)
        }}
        onEnd={() => setState("ended")}
        onSwap={() => setSwapped((s) => !s)}
        onLobby={() => setState("idle")}
        onAcknowledge={(id) => setAcked((a) => ({ ...a, [id]: new Date().toISOString() }))}
        onSign={() => setState("signed")}
      />
    </main>
  );
}
