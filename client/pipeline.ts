// Pipeline (design sections 4, 6 and 7): wires the stream, the audio source, the pure core in `shared/` and
// the server routes into the store. Framework-free; the network, the WebSocket and the clock are injected.
// Warnings come only from the rule table through `shared/visit.ts` (`setChart`, `setRecord`); this file
// never builds a warning and never sends one to the LLM.
import { z } from "zod";
import {
  filterPatch,
  mergeChart,
  normaliseMedications,
  removeItem,
  type DroppedItem,
} from "../shared/chart";
import { beginAllowed, beginVisit, checkedInRecord, reduceCheckIn } from "../shared/checkin";
import { assembleNote, buildFallbackNote, buildNoteInput } from "../shared/note";
import {
  ChartPatchSchema,
  IdCardSchema,
  NoteSchema,
  PatientRecordSchema,
  type Chart,
  type ChartPatch,
  type IdCard,
  type PatientRecord,
  type Turn,
} from "../shared/schema";
import { buildKeyTerms, reduceTurns, type IncomingTurn } from "../shared/turns";
import {
  acknowledgeWarning,
  attachFromTurn,
  IDLE_VISIT,
  reduceVisit,
  setChart,
  setRecord,
  stampCaught,
} from "../shared/visit";
import type { AudioSource } from "./audio";
import type { ReplayPlayer } from "./audio/player";
import { AudioClock, pcmMs } from "./audioClock";
import {
  INITIAL_STATE,
  selectAttach,
  setExtraction,
  setNote,
  withTurns,
  withVisit,
  type AppState,
  type Store,
} from "./store";
import { endVisit, StreamClient, type SocketLike, type StreamEvent } from "./stream";

/** What the pipeline needs from a stream: the live client, or the silent one of the offline replay. */
type StreamLike = Pick<StreamClient, "start" | "sendAudio" | "updateKeyTerms" | "terminate">;

/** The offline replay has no WebSocket and no token (Req 8.8). */
const OFFLINE_STREAM: StreamLike = {
  async start() {},
  sendAudio() {},
  updateKeyTerms() {},
  async terminate() {},
};

type Sleep = (ms: number) => Promise<void>;
const realSleep: Sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ================================================================ 8.1 extraction queue

/** Turns of context sent with the new turn (design 7.1: turns n-6..n). */
export const EXTRACTION_WINDOW = 6;
/** Default waits after a 429 without a usable Retry-After header (Req 4.13). */
export const DEFAULT_BACKOFF_MS = [1000, 2000, 4000];
/** Retries after a 429, so 4 calls at most per attempt (Req 4.13). */
export const MAX_RATE_LIMIT_RETRIES = 3;

export interface ExtractionContext {
  turns: readonly Turn[];
  chart: Chart;
  record?: PatientRecord | undefined;
}

export interface ExtractionDeps {
  fetch: typeof fetch;
  sleep: Sleep;
  /** Read at the moment a turn is processed, so the chart already holds every earlier patch. */
  context: () => ExtractionContext;
  /** "pending" is shown as "updating" (Req 4.12); "failed" as "not extracted" (Req 4.5, 4.14). */
  onStatus: (turnId: string, status: Turn["extraction"]) => void;
  /** A validated, filtered, normalised patch, called in turn order, one at a time (Req 4.11). */
  onPatch: (patch: ChartPatch, dropped: DroppedItem[]) => void;
  url?: string;
  backoffMs?: number[];
}

type Call = { kind: "ok"; patch: ChartPatch } | { kind: "invalid"; error: string } | { kind: "failed" };

/** Serial queue: one call at a time, in turn order, the queue always moves on (Req 4.11, 4.14). */
export class ExtractionQueue {
  private pending: { id: string; order: number }[] = [];
  private seen = new Set<string>();
  private loop: Promise<void> | undefined;

  constructor(private readonly deps: ExtractionDeps) {}

  /** Add a final turn. A turn id is accepted once (duplicate delivery adds nothing). */
  enqueue(turn: Pick<Turn, "id" | "order">): void {
    if (this.seen.has(turn.id)) return;
    this.seen.add(turn.id);
    this.pending.push({ id: turn.id, order: turn.order });
    this.pending.sort((a, b) => a.order - b.order);
    this.kick();
  }

  /** Resolves when nothing is waiting or running (end-visit step, Req 1.4). */
  async drain(): Promise<void> {
    while (this.loop) await this.loop;
  }

  private kick(): void {
    if (this.loop) return;
    const run = (async () => {
      await null; // never finish before `this.loop` is set
      try {
        for (let next = this.pending.shift(); next; next = this.pending.shift()) {
          this.deps.onStatus(next.id, "pending");
          try {
            await this.process(next.id);
          } catch {
            this.deps.onStatus(next.id, "failed");
          }
        }
      } finally {
        this.loop = undefined;
      }
    })();
    this.loop = run;
  }

  private async process(id: string): Promise<void> {
    const ctx = this.deps.context();
    const index = ctx.turns.findIndex((t) => t.id === id);
    if (index < 0) return;
    const window = ctx.turns
      .slice(Math.max(0, index - EXTRACTION_WINDOW), index + 1)
      .map((t) => ({ id: t.id, order: t.order, speaker: t.speaker, text: t.text }));
    const body = {
      turnId: id,
      turns: window,
      chart: ctx.chart,
      ...(ctx.record
        ? {
            record: {
              conditions: ctx.record.conditions,
              medications: ctx.record.medications,
              allergies: ctx.record.allergies,
            },
          }
        : {}),
    };

    // Invalid answer: retry once with the validation error appended (Req 4.5).
    let validationError: string | undefined;
    for (let attempt = 0; attempt < 2; attempt++) {
      const call = await this.call(validationError ? { ...body, validationError } : body);
      if (call.kind === "failed") return void this.deps.onStatus(id, "failed");
      if (call.kind === "ok") {
        const { patch, dropped } = filterPatch(call.patch, this.deps.context().turns); // Req 4.7, 4.8
        this.deps.onPatch(normaliseMedications(patch), dropped); // Req 4.9, 4.10
        return void this.deps.onStatus(id, "done");
      }
      validationError = call.error;
    }
    this.deps.onStatus(id, "failed");
  }

  /** One logical call: a 429 waits and tries again, up to 3 retries, without dropping the turn (Req 4.13). */
  private async call(body: unknown): Promise<Call> {
    const backoff = this.deps.backoffMs ?? DEFAULT_BACKOFF_MS;
    for (let tries = 0; ; tries++) {
      let res: Response;
      try {
        res = await this.deps.fetch(this.deps.url ?? "/api/extract", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
      } catch {
        return { kind: "failed" }; // unreachable (Req 4.14)
      }
      if (res.status === 429) {
        if (tries >= MAX_RATE_LIMIT_RETRIES) return { kind: "failed" };
        const secs = Number(res.headers.get("Retry-After"));
        const fallback = backoff[Math.min(tries, backoff.length - 1)] ?? 1000;
        await this.deps.sleep(Number.isFinite(secs) && secs > 0 ? secs * 1000 : fallback);
        continue;
      }
      if (res.status === 422) return { kind: "invalid", error: "the model answer did not match the schema" };
      if (!res.ok) return { kind: "failed" }; // 5xx, timeout, other (Req 4.14)
      let json: unknown;
      try {
        json = await res.json();
      } catch {
        return { kind: "invalid", error: "the answer was not JSON" };
      }
      const parsed = ChartPatchSchema.safeParse(json); // Req 4.4: nothing unvalidated reaches the chart
      if (parsed.success) return { kind: "ok", patch: parsed.data };
      return { kind: "invalid", error: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") };
    }
  }
}

// ================================================================ pipeline

const NoteDraftSchema = NoteSchema.pick({ subjective: true, objective: true, assessment: true, plan: true });

export interface PipelineDeps {
  store: Store;
  fetch?: typeof fetch;
  /** WebSocket factory for the stream client; the browser WebSocket when absent. */
  connect?: (url: string) => SocketLike;
  sleep?: Sleep;
  newVisitId?: () => string;
  now?: () => Date;
  reconnectDelaysMs?: number[];
  terminateTimeoutMs?: number;
  extractionBackoffMs?: number[];
  /** Monotonic wall clock in ms for the audio clock of the replay (Req 13.1); `performance.now` when absent. */
  wallMs?: () => number;
  /** Static hosted demo (Req 15.6): the note is the one built from the chart; no draft is asked for. */
  chartNoteOnly?: boolean;
}

export interface Pipeline {
  /** Load records and ID cards (8.6). A bad record list refuses Begin; a bad card list hides Scan only. */
  loadClinic(): Promise<void>;
  enterClinic(): void;
  openScan(): void;
  scanCard(card: IdCard): void;
  /** The doctor picks from "which patient?" at check-in (Req 12.5). */
  chooseCheckIn(recordId: string): void;
  /** "Not this patient": detach the check-in result (Req 12.5). */
  notThisPatient(): void;
  /**
   * Start a visit with a microphone or file source, or with `replay`: the stored final turns of a demo, no audio
   * and no AssemblyAI (Req 8.8). `speed` above 1 plays the replay faster.
   */
  begin(
    opts:
      | { source: AudioSource; demo?: string }
      | { replay: IncomingTurn[]; speed?: number; demo: string; player?: ReplayPlayer },
  ): Promise<boolean>;
  end(): Promise<void>;
  /** Back to idle after `ended` without signing (Req 1.7). */
  discard(): void;
  /** The doctor picks a patient from the name choice or changes the patient (Req 3.4, 3.5). */
  chooseRecord(recordId: string): void;
  swapSpeakers(): void;
  acknowledge(warningId: string): void;
  removeChartItem(key: string): void;
  /** Note generation (8.4); also the "Try again" action (Req 7.12). */
  generateNote(): Promise<void>;
  /** Resolves when the extraction queue is empty. */
  drain(): Promise<void>;
}

const first = (s: string) => s.split("\n")[0] ?? s;

export function createPipeline(deps: PipelineDeps): Pipeline {
  const { store } = deps;
  const doFetch: typeof fetch = deps.fetch ?? ((...a) => fetch(...a));
  const sleep = deps.sleep ?? realSleep;
  const newVisitId = deps.newVisitId ?? (() => `v${(deps.now?.() ?? new Date()).getTime().toString(36)}`);
  const nowIso = () => (deps.now?.() ?? new Date()).toISOString();

  let stream: StreamLike | undefined;
  let source: AudioSource | undefined;
  let starting = false;
  let queue = makeQueue();
  const newClock = () => new AudioClock(deps.wallMs);
  let clock = newClock(); // stream audio clock of the running visit (Req 13.1)

  function makeQueue(): ExtractionQueue {
    return new ExtractionQueue({
      fetch: doFetch,
      sleep,
      ...(deps.extractionBackoffMs ? { backoffMs: deps.extractionBackoffMs } : {}),
      context: () => {
        const s = store.getState();
        return { turns: s.turns.turns, chart: s.visit.chart, record: s.visit.record };
      },
      onStatus: (id, status) => store.update((s) => setExtraction(s, id, status)),
      // 8.3: patch -> merge -> checks -> store. `setChart` re-runs checkMedications (Req 6.9).
      onPatch: (patch, dropped) =>
        store.update((s) => {
          const chart = mergeChart(s.visit.chart, patch);
          const next = withVisit(s, stampCaught(s.visit, setChart(s.visit, chart), clock.now())); // Req 13.1
          return dropped.length ? { ...next, dropped: [...next.dropped, ...dropped] } : next;
        }),
    });
  }

  // ---------------------------------------------------------------- 8.6 check-in and clinic data

  async function readList<T>(url: string, schema: z.ZodType<T>): Promise<{ ok: true; list: T[] } | { ok: false; error: string }> {
    try {
      const res = await doFetch(url);
      const body: unknown = await res.json().catch(() => undefined);
      if (!res.ok) {
        const b = (body ?? {}) as { error?: unknown; file?: unknown; field?: unknown };
        const where = [b.file, b.field].filter((x) => typeof x === "string" && x !== "").join(": ");
        const why = typeof b.error === "string" ? b.error : `status ${res.status}`;
        return { ok: false, error: where ? `${why} (${where})` : why };
      }
      const parsed = z.array(schema).safeParse(body);
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        return { ok: false, error: `${url} is invalid at ${issue?.path.join(".") ?? ""}: ${issue?.message ?? ""}` };
      }
      return { ok: true, list: parsed.data };
    } catch {
      return { ok: false, error: `Could not reach the server for ${url}.` };
    }
  }

  async function loadClinic(): Promise<void> {
    const [records, cards] = await Promise.all([
      readList("/api/patients", PatientRecordSchema),
      readList("/api/idcards", IdCardSchema),
    ]);
    store.update((s) => {
      const { recordsError: _r, idCardsError: _c, ...rest } = s;
      return {
        ...rest,
        records: records.ok ? records.list : [],
        idCards: cards.ok ? cards.list : [],
        ...(records.ok ? {} : { recordsError: records.error }),
        ...(cards.ok ? {} : { idCardsError: cards.error }),
      };
    });
  }

  /** Check-in changes only `checkIn`; a running visit is untouched (Req 12.1, 12.12). */
  const checkInAction = (fn: (s: AppState) => AppState["checkIn"]) =>
    store.update((s) => {
      const checkIn = fn(s);
      return checkIn === s.checkIn ? s : { ...s, checkIn };
    });

  // ---------------------------------------------------------------- 8.2 record open and key terms

  /** Attach or change the record, re-check, rebuild the key terms and update the open session (Req 3.7, 3.8). */
  function openRecord(record: PatientRecord | undefined): void {
    const terms = buildKeyTerms(record);
    store.update((s) => {
      const { choices: _c, ...rest } = s;
      return { ...withVisit(rest, stampCaught(s.visit, setRecord(s.visit, record), clock.now())), keyTerms: terms };
    });
    stream?.updateKeyTerms(terms); // no reconnect; the terms are kept for a later one
  }

  function onTurnFinal(turn: IncomingTurn): void {
    const before = store.getState();
    if (before.turns.turns.some((t) => t.id === turn.id)) return; // duplicate delivery adds nothing (Req 2.8)
    store.update((s) => withTurns(s, reduceTurns(s.turns, { type: "final", turn })));
    const added = store.getState().turns.turns.find((t) => t.id === turn.id);
    if (added) queue.enqueue(added);
    // Name matcher: the fallback, only while no record is attached (Req 3.3, 3.5).
    const s = store.getState();
    if (s.visit.state !== "listening") return;
    const current = selectAttach(s);
    const next = attachFromTurn(current, turn.text, s.records);
    if (next === current) return;
    if (next.record) openRecord(next.record);
    else store.update((st) => (next.choices ? { ...st, choices: next.choices } : st));
  }

  function onStreamEvent(e: StreamEvent): void {
    if (store.getState().visit.state !== "listening") return;
    if (e.type === "partial") store.update((s) => withTurns(s, reduceTurns(s.turns, { type: "partial", turn: e.turn })));
    else onTurnFinal(e.turn);
  }

  function reset(s: AppState): AppState {
    return {
      ...INITIAL_STATE,
      records: s.records,
      idCards: s.idCards,
      ...(s.recordsError ? { recordsError: s.recordsError } : {}),
      ...(s.idCardsError ? { idCardsError: s.idCardsError } : {}),
      checkIn: reduceCheckIn(s.checkIn, { type: "visitReturnedIdle" }),
    };
  }

  // ---------------------------------------------------------------- begin and end

  /** Delivers stored turns to the same handler the stream uses, at their original pace (Req 8.8). */
  function replaySource(turns: readonly IncomingTurn[], speed = 1, player?: ReplayPlayer): AudioSource {
    let running = false;
    return {
      async start(_onFrame, onEnd) {
        running = true;
        void (async () => {
          if (player) {
            // Played aloud: a turn is delivered when the audio has reached its end, as a stream would (Req 15.4).
            await player.start();
            for (const turn of turns) {
              const at = turn.endMs ?? turn.startMs;
              while (running && player.positionMs() < at) await sleep(Math.max(1, at - player.positionMs()));
              if (!running) return;
              clock.seek(at, 1);
              onStreamEvent({ type: "final", turn });
            }
            if (running) {
              running = false;
              onEnd?.();
            }
            return;
          }
          let previous = turns[0]?.startMs ?? 0;
          for (const turn of turns) {
            await sleep(Math.max(0, turn.startMs - previous) / (speed > 0 ? speed : 1));
            if (!running) return;
            previous = turn.startMs;
            if (turn.endMs !== undefined) clock.seek(turn.endMs, speed > 0 ? speed : 1); // the turn is over (Req 13.1)
            onStreamEvent({ type: "final", turn });
          }
          if (running) {
            running = false;
            onEnd?.();
          }
        })();
      },
      async stop() {
        running = false;
        await player?.stop();
      },
    };
  }

  async function begin(opts: Parameters<Pipeline["begin"]>[0]): Promise<boolean> {
    const s0 = store.getState();
    if (starting || s0.visit.state !== "idle") return false; // a second Begin keeps the visit (Req 1.6)
    if (s0.recordsError) {
      store.update((s) => ({ ...s, error: `Cannot start a visit: ${s.recordsError}` })); // Req 3.10
      return false;
    }
    if (!beginAllowed(s0.checkIn)) return false; // only inside the clinic (Req 12.2)
    starting = true;
    const terms = buildKeyTerms(checkedInRecord(s0.checkIn, s0.records)); // 2.9, 12.5
    const replay = "replay" in opts;
    const visitClock = newClock();
    const audio = "replay" in opts ? replaySource(opts.replay, opts.speed, opts.player) : opts.source;
    const client: StreamLike = replay
      ? OFFLINE_STREAM
      : new StreamClient({
          keyTerms: terms,
          onEvent: onStreamEvent,
          clockMs: () => visitClock.now(),
          onStatus: (status, detail) =>
            store.update((s) => {
              const { error: _e, ...rest } = s;
              return { ...rest, connection: status, ...(detail !== undefined ? { error: detail } : {}) };
            }),
          ...(deps.connect ? { connect: deps.connect } : {}),
          fetch: doFetch,
          sleep,
          ...(deps.reconnectDelaysMs ? { reconnectDelaysMs: deps.reconnectDelaysMs } : {}),
          ...(deps.terminateTimeoutMs !== undefined ? { terminateTimeoutMs: deps.terminateTimeoutMs } : {}),
        });
    try {
      try {
        await client.start(); // token, socket, model check: on failure the state stays idle (Req 2.3, 9.6)
      } catch {
        return false; // the status callback already put the reason on the screen
      }
      const started = beginVisit(store.getState().visit, store.getState().checkIn, store.getState().records, {
        id: newVisitId(),
        ...(opts.demo !== undefined ? { demo: opts.demo } : {}),
      });
      if (started.state !== "listening") {
        await client.terminate();
        return false;
      }
      stream = client;
      source = audio;
      clock = visitClock;
      queue = makeQueue();
      store.update((s) => ({
        ...s,
        visit: started,
        turns: { ...INITIAL_STATE.turns },
        dropped: [],
        keyTerms: terms,
        noteStatus: "idle",
        connection: "listening",
      }));
      try {
        // A recorded visit ends itself when its audio does (Sena, 4 Dec: "it showed the interactions, then what?"):
        // a moment for the last line, then the same End as the button, so the SOAP note follows. The microphone
        // never ends by itself; the doctor presses End visit.
        await audio.start(
          (frame) => {
            visitClock.addMs(pcmMs(frame.length));
            client.sendAudio(frame);
          },
          "replay" in opts && opts.player ? () => void setTimeout(() => void end(), 2000) : undefined, // wall clock, not the visit clock
        );
      } catch (err) {
        // Mic denied or absent (Req 2.12): back to idle, with the reason.
        await client.terminate();
        stream = undefined;
        source = undefined;
        store.update((s) => ({ ...s, visit: IDLE_VISIT, turns: INITIAL_STATE.turns, connection: "idle", error: first((err as Error).message) }));
        return false;
      }
      return true;
    } finally {
      starting = false;
    }
  }

  async function end(): Promise<void> {
    if (store.getState().visit.state !== "listening" || !stream || !source) return;
    const s = stream;
    const src = source;
    // Terminate, wait for Termination, stop audio, drain the extraction queue (Req 1.4).
    await endVisit({ stream: s, source: src, drain: () => queue.drain() });
    stream = undefined;
    source = undefined;
    store.update((st) => {
      const { partial: _p, ...turns } = st.turns;
      return withVisit({ ...st, turns }, reduceVisit(st.visit, { type: "end" }));
    });
    await generateNote(); // Req 1.5
  }

  function discard(): void {
    const s = store.getState();
    if (reduceVisit(s.visit, { type: "discard" }) === s.visit) return;
    queue = makeQueue();
    store.update(reset);
  }

  // ---------------------------------------------------------------- 8.4 note generation

  async function requestDraft(input: unknown): Promise<z.infer<typeof NoteDraftSchema> | undefined> {
    for (let attempt = 0; attempt < 2; attempt++) {
      // Retry once if the call fails or the answer is invalid (Req 7.4).
      try {
        const res = await doFetch("/api/note", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(input),
        });
        if (!res.ok) continue;
        const parsed = NoteDraftSchema.safeParse(await res.json());
        if (parsed.success) return parsed.data;
      } catch {
        // try again
      }
    }
    return undefined;
  }

  async function generateNote(): Promise<void> {
    const s0 = store.getState();
    if (s0.visit.state !== "ended" || s0.noteStatus === "generating") return;
    store.update((s) => {
      const { noteError: _e, ...rest } = setNote(s, undefined);
      return { ...rest, noteStatus: "generating" };
    });
    const v = store.getState().visit;
    const input = buildNoteInput(v.turns, v.chart, v.record, v.warningsShown);
    // Recorded demo: the note the language model wrote for this visit, recorded once (data/demos/*/*.note.json)
    // and assembled exactly like a live draft; with no recording, the chart note (Req 15.6).
    const draft = await requestDraft(input);
    if (deps.chartNoteOnly && !draft) {
      if (store.getState().visit.state !== "ended") return;
      store.update((s) => ({ ...setNote(s, buildFallbackNote(s.visit)), noteStatus: "chart" })); // Req 15.6
      return;
    }
    const current = store.getState();
    if (current.visit.state !== "ended") return; // discarded or signed meanwhile
    if (draft) {
      store.update((s) => ({ ...setNote(s, assembleNote(draft, s.visit)), noteStatus: "ready" })); // 7.5 to 7.9
    } else {
      store.update((s) => ({
        ...setNote(s, buildFallbackNote(s.visit)), // 7.12: the doctor is never left without a note
        noteStatus: "fallback",
        noteError: "The note could not be written automatically. This is a basic note from the chart. Try again.",
      }));
    }
  }

  return {
    loadClinic,
    enterClinic: () => checkInAction((s) => reduceCheckIn(s.checkIn, { type: "enter" })),
    openScan: () => checkInAction((s) => reduceCheckIn(s.checkIn, { type: "openScan" })),
    scanCard: (card) => checkInAction((s) => reduceCheckIn(s.checkIn, { type: "scan", card, records: s.records })),
    chooseCheckIn: (recordId) =>
      checkInAction((s) => reduceCheckIn(s.checkIn, { type: "choose", recordId, records: s.records })),
    notThisPatient: () => checkInAction((s) => reduceCheckIn(s.checkIn, { type: "detach" })),
    begin,
    end,
    discard,
    chooseRecord(recordId) {
      const s = store.getState();
      const record = s.records.find((r) => r.id === recordId);
      if (record && (s.visit.state === "listening" || s.visit.state === "ended")) openRecord(record);
    },
    swapSpeakers: () => store.update((s) => withTurns(s, reduceTurns(s.turns, { type: "swap" }))),
    acknowledge: (id) => store.update((s) => withVisit(s, acknowledgeWarning(s.visit, id, nowIso()))),
    removeChartItem: (key) => store.update((s) => withVisit(s, setChart(s.visit, removeItem(s.visit.chart, key)))),
    generateNote,
    drain: () => queue.drain(),
  };
}
