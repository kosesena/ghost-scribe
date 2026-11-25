import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import type { Speaker } from "../shared/schema";
import { MicSource } from "./audio";
import { createPipeline } from "./pipeline";
import { createStore, selectWarnings, type AppState } from "./store";
import { demoVisitAt, type DemoState } from "./room/demoVisit";
import { ViewHost } from "./room/ViewHost";

// Live path (task 9.1): the store, pipeline and stream are created once here, above the view layer, so a
// view switch never remounts them. `?state=idle|listening|ended|signed` keeps the static fixture for
// screenshots and tests; its control bar actions step the fixture through its states.
const other = (s: Speaker): Speaker => (s === "doctor" ? "patient" : "doctor");

/** Dev aid: `?state=idle|listening|ended|signed` opens the fixture in that state. */
function fixtureState(): DemoState | undefined {
  const q = typeof location === "undefined" ? null : new URLSearchParams(location.search).get("state");
  return q === "idle" || q === "listening" || q === "ended" || q === "signed" ? q : undefined;
}

export function App() {
  const fixture = fixtureState();
  return fixture ? <FixtureApp initial={fixture} /> : <LiveApp />;
}

const CONNECTION_TEXT: Record<AppState["connection"], string> = {
  idle: "Connection: not listening",
  connecting: "Connection: connecting",
  listening: "Connection: listening",
  reconnecting: "Connection: reconnecting",
  ended: "Connection: ended",
  error: "Connection: error",
};

function LiveApp() {
  const [{ store, pipeline }] = useState(() => {
    const store = createStore();
    return { store, pipeline: createPipeline({ store }) };
  });
  const state = useSyncExternalStore(store.subscribe, store.getState);
  useEffect(() => {
    void pipeline.loadClinic();
  }, [pipeline]);

  const warnings = useMemo(() => selectWarnings(state), [state.visit]);
  const partial = state.turns.partial ? { speaker: state.turns.partial.speaker, text: state.turns.partial.text } : undefined;
  const problem = state.error ?? state.recordsError;

  return (
    <main>
      <ViewHost
        visit={state.visit}
        warnings={warnings}
        {...(partial ? { partial } : {})}
        connection={CONNECTION_TEXT[state.connection]}
        // Begin uses the microphone for now; demo WAV files come in Phase 10.
        onBegin={() => void pipeline.begin({ source: new MicSource() })}
        onEnd={() => void pipeline.end()}
        onSwap={() => pipeline.swapSpeakers()}
        onLobby={() => pipeline.discard()}
        onAcknowledge={(id) => pipeline.acknowledge(id)}
        onEnterClinic={() => pipeline.enterClinic()}
      />
      {problem && <p role="alert">{problem}</p>}
    </main>
  );
}

function FixtureApp({ initial }: { initial: DemoState }) {
  const [state, setState] = useState<DemoState>(initial);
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
