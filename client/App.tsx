import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { DEMOS } from "../shared/demo";
import type { WaitingId } from "./room/KiroDialogue";
import type { Speaker } from "../shared/schema";
import { AudibleFileSource, FileSource, MicSource } from "./audio";
import { DemoError, fetchDemoAudio, fetchDemoTurns } from "./demo";
import { createPipeline } from "./pipeline";
import { createNoteActions } from "./notes";
import { ErrorSurface } from "./panels";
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
  const [{ store, pipeline, notes }] = useState(() => {
    const store = createStore();
    return { store, pipeline: createPipeline({ store }), notes: createNoteActions({ store }) };
  });
  const [signing, setSigning] = useState(false);
  const [signError, setSignError] = useState<string>();
  const state = useSyncExternalStore(store.subscribe, store.getState);
  // The doctor's choice of audio for Begin: a demo id, or the microphone (Req 8.2, 8.5).
  const [demo, setDemo] = useState<string>();
  // Kiro's dialogue (Claude Code, Sena 26 Nov): the waiting patients at reception are the demo visits.
  // Picking one scans their synthetic ID card (the same check-in path) and selects their recording.
  const [chosen, setChosen] = useState<WaitingId>();
  const WAITING: Record<WaitingId, { record: string; demo: string }> = {
    p1: { record: "p1-maria-lindqvist", demo: "visit-1" },
    p2: { record: "p2-tomas-okafor", demo: "visit-2" },
    p3: { record: "p3-priya-nandakumar", demo: "visit-3" },
  };
  const choosePatient = (id: WaitingId) => {
    const w = WAITING[id];
    const record = state.records.find((r) => r.id === w.record);
    const card = record && state.idCards.find((c) => c.idNumber === record.idNumber);
    setChosen(id);
    setDemo(w.demo);
    if (card) {
      pipeline.openScan();
      pipeline.scanCard(card);
    }
  };
  const fail = (err: unknown) =>
    store.update((s) => ({ ...s, error: err instanceof DemoError ? err.message : "The demo could not start." }));
  // Only the audio source differs between live and demo; the pipeline cannot tell them apart (Req 8.5).
  const begin = async () => {
    if (demo === undefined) return void (await pipeline.begin({ source: new MicSource() }));
    try {
      const wav = await fetchDemoAudio(demo);
      await pipeline.begin({ source: new AudibleFileSource(new FileSource(wav), wav), demo }); // heard as well as sent
    } catch (err) {
      fail(err);
    }
  };
  const replay = async () => {
    if (demo === undefined) return;
    try {
      await pipeline.begin({ replay: await fetchDemoTurns(demo), demo });
    } catch (err) {
      fail(err);
    }
  };
  useEffect(() => {
    void pipeline.loadClinic();
  }, [pipeline]);

  const warnings = useMemo(() => selectWarnings(state), [state.visit]);
  const partial = state.turns.partial ? { speaker: state.turns.partial.speaker, text: state.turns.partial.text } : undefined;
  const problem = state.error ?? state.recordsError;
  const run = async (job: Promise<string | undefined>) => {
    setSigning(true);
    setSignError(undefined);
    const failed = await job;
    setSigning(false);
    setSignError(failed);
  };

  return (
    <main>
      <ViewHost
        visit={state.visit}
        warnings={warnings}
        dropped={state.dropped}
        {...(partial ? { partial } : {})}
        connection={CONNECTION_TEXT[state.connection]}
        demoPicker={{ selected: demo, onSelect: setDemo, onReplay: () => void replay() }}
        onBegin={() => void begin()}
        onEnd={() => void pipeline.end()}
        onSwap={() => pipeline.swapSpeakers()}
        onLobby={() => pipeline.discard()}
        onAcknowledge={(id) => pipeline.acknowledge(id)}
        onEnterClinic={() => pipeline.enterClinic()}
        onPatientChosen={choosePatient}
        {...(chosen ? { chosenPatient: chosen } : {})}
        onBeginChosen={() => void begin()}
        checkIn={{
          state: state.checkIn,
          cards: state.idCards,
          ...(state.idCardsError ? { cardsError: state.idCardsError } : {}),
          onEnter: () => pipeline.enterClinic(),
          onOpenScan: () => pipeline.openScan(),
          onScanCard: (card) => pipeline.scanCard(card),
          onChoose: (id) => pipeline.chooseCheckIn(id),
          onNotThisPatient: () => pipeline.notThisPatient(),
        }}
        onRemoveItem={(key) => pipeline.removeChartItem(key)}
        records={state.records}
        {...(state.choices ? { choices: state.choices } : {})}
        onChooseRecord={(id) => pipeline.chooseRecord(id)}
        noteStatus={state.noteStatus}
        {...(state.noteError ? { noteError: state.noteError } : {})}
        onTryAgain={() => void pipeline.generateNote()}
        onEditStatement={(sec, i, text) => notes.edit(sec, i, text)}
        onSign={() => void run(notes.sign())}
        onAddAddendum={(text) => void run(notes.addendum(text))}
        signing={signing}
        {...(signError ? { signError } : {})}
      />
      <ErrorSurface message={problem} connection={state.connection} onUseDemo={() => setDemo(DEMOS[0]?.id)} />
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
