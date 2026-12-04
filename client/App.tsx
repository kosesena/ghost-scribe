import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { DEMOS } from "../shared/demo";
import type { WaitingId } from "./room/KiroDialogue";
import type { Speaker } from "../shared/schema";
import { AudibleFileSource, FileSource, MicSource } from "./audio";
import { WavPlayer } from "./audio/player";
import { setSubtitleTrack } from "./room/subtitleTrack";
import type { StaticApi, StaticDemoData } from "./staticDemo";
import { DemoError, fetchDemoAudio, fetchDemoTurns } from "./demo";
import { createPipeline } from "./pipeline";
import { createNoteActions } from "./notes";
import { ErrorSurface, RecordedDemoNotice } from "./panels";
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

/** The static hosted demo (Req 15): bundled data and a fetch that answers /api from it. Absent in a normal build. */
export interface StaticDemo {
  data: StaticDemoData;
  api: StaticApi;
}

export function App({ staticDemo }: { staticDemo?: StaticDemo } = {}) {
  const fixture = fixtureState();
  return fixture ? <FixtureApp initial={fixture} /> : <LiveApp {...(staticDemo ? { staticDemo } : {})} />;
}

const CONNECTION_TEXT: Record<AppState["connection"], string> = {
  idle: "Connection: not listening",
  connecting: "Connection: connecting",
  listening: "Connection: listening",
  reconnecting: "Connection: reconnecting",
  ended: "Connection: ended",
  error: "Connection: error",
};

function LiveApp({ staticDemo }: { staticDemo?: StaticDemo }) {
  const [{ store, pipeline, notes }] = useState(() => {
    const store = createStore();
    const net = staticDemo ? { fetch: staticDemo.api.fetch } : {};
    return {
      store,
      pipeline: createPipeline({ store, ...net, ...(staticDemo ? { chartNoteOnly: true } : {}) }),
      notes: createNoteActions({ store, ...net }),
    };
  });
  const [signing, setSigning] = useState(false);
  const [signError, setSignError] = useState<string>();
  const state = useSyncExternalStore(store.subscribe, store.getState);
  // The doctor's choice of audio for Begin: a demo id, or the microphone (Req 8.2, 8.5).
  const [demo, setDemo] = useState<string | undefined>(staticDemo ? DEMOS[0]?.id : undefined); // a recorded demo always has one chosen
  // Kiro's dialogue (Claude Code, Sena 26 Nov): the waiting patients at reception are the demo visits.
  // Picking one scans their synthetic ID card (the same check-in path) and selects their recording.
  const [chosen, setChosen] = useState<WaitingId>();
  const WAITING: Record<WaitingId, { record: string; demo: string }> = {
    p1: { record: "p1-maria-lindqvist", demo: "visit-1" },
    p2: { record: "p2-tomas-okafor", demo: "visit-2" },
    p3: { record: "p3-priya-nandakumar", demo: "visit-3" },
  };
  // From the exam room, one button checks the patient in and starts the visit (Sena, 4 Dec).
  const [startWanted, setStartWanted] = useState(false);
  const choosePatient = (id: WaitingId, start = false) => {
    const w = WAITING[id];
    if (start) setStartWanted(true);
    const record = state.records.find((r) => r.id === w.record);
    const card = record && state.idCards.find((c) => c.idNumber === record.idNumber);
    setChosen(id);
    setDemo(w.demo);
    if (card) {
      pipeline.openScan();
      pipeline.scanCard(card);
    }
  };
  // A patient checked in by scanning their ID card gets the same "Go to the exam room" step as one picked from
  // the waiting line (Sena, 4 Dec: after "Room 2" nothing told the visitor where to go).
  const matchedRecord = state.checkIn.result?.kind === "match" ? state.checkIn.result.record.id : undefined;
  useEffect(() => {
    if (!matchedRecord) return;
    const id = (Object.keys(WAITING) as WaitingId[]).find((k) => WAITING[k].record === matchedRecord);
    if (id && id !== chosen) { setChosen(id); setDemo(WAITING[id].demo); }
  }, [matchedRecord]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!startWanted || !chosen || matchedRecord !== WAITING[chosen].record || demo !== WAITING[chosen].demo) return;
    setStartWanted(false);
    void begin();
  }, [startWanted, matchedRecord, demo, chosen]); // eslint-disable-line react-hooks/exhaustive-deps
  const fail = (err: unknown) =>
    store.update((s) => ({ ...s, error: err instanceof DemoError ? err.message : "The demo could not start." }));
  // Only the audio source differs between live and demo; the pipeline cannot tell them apart (Req 8.5).
  const begin = async () => {
    if (staticDemo) {
      // Recorded demo: the stored turns, delivered as the stored audio plays aloud (Req 15.4).
      const id = demo ?? DEMOS[0]!.id;
      try {
        const res = await fetch(staticDemo.data.audio[id] ?? "");
        if (!res.ok) throw new DemoError("The audio for this demo is not available.");
        const wav = await res.arrayBuffer();
        staticDemo.api.useDemo(id);
        const player = new WavPlayer(wav);
        const turns = staticDemo.data.turns[id] ?? [];
        setSubtitleTrack({ turns, positionMs: () => player.positionMs() }); // subtitles follow the audio, not the pipeline
        await pipeline.begin({ replay: turns, demo: id, player });
      } catch (err) {
        fail(err instanceof DemoError ? err : new DemoError("The recorded demo could not start."));
      }
      return;
    }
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
        {...(staticDemo ? { recordedDemo: true } : {})}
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
      {staticDemo && <RecordedDemoNotice />}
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
