import { useState } from "react";
import { demoVisitAt, type DemoState } from "./room/demoVisit";
import { ViewHost } from "./room/ViewHost";

// PLACEHOLDER: the buttons below stand in for the Controls of task 9.1 and step the demo fixture
// through its states so each camera shot can be seen. The real store, pipeline and stream replace them.
const STATES: { state: DemoState; label: string }[] = [
  { state: "idle", label: "Lobby (idle)" },
  { state: "listening", label: "Live visit (listening)" },
  { state: "ended", label: "Note (ended)" },
];

export function App() {
  const [state, setState] = useState<DemoState>("listening");
  const data = demoVisitAt(state);
  return (
    <main>
      <h1>Ghost Scribe</h1>
      <p>Demo with synthetic data. Placeholder controls:</p>
      <div role="group" aria-label="Demo state (placeholder)">
        {STATES.map((s) => (
          <button key={s.state} type="button" aria-pressed={state === s.state} onClick={() => setState(s.state)}>
            {s.label}
          </button>
        ))}
      </div>
      <ViewHost visit={data.visit} warnings={data.warnings} {...(data.partial ? { partial: data.partial } : {})} />
    </main>
  );
}
