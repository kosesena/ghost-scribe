// Proves: Req 13.1 to 13.5 (time to catch from the audio end of the turn that named the drug), 7.10 (the note
// text survives render and parse)
// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { AudioClock } from "../client/audioClock";
import { WarningBanner } from "../client/panels";
import { createPipeline } from "../client/pipeline";
import { parseTurn } from "../client/stream";
import { createStore } from "../client/store";
import { buildWarningsSection, parseNote, renderNote } from "../shared/note";
import type { Chart, Turn, Visit } from "../shared/schema";
import { EMPTY_CHART } from "../shared/chart";
import { IDLE_VISIT, formatCaught, reduceVisit, setChart, stampCaught } from "../shared/visit";
import { FakeServer } from "./fakes/fakeStream";
import { FakeSource, byName, cardOf, fakeApi } from "./fakes/fakeApi";

afterEach(cleanup);

const turn = (n: number, endMs: number | undefined, text = "x"): Turn => ({
  id: `t${n}`,
  order: n,
  speaker: "patient",
  rawSpeakerLabel: "B",
  text,
  startMs: 0,
  ...(endMs !== undefined ? { endMs } : {}),
  extraction: "done",
});

const med = (name: string, turnId: string): Chart["medications"][number] => ({
  name,
  canonical: name,
  status: "current",
  unchecked: false,
  sourceTurnIds: [turnId],
  evidence: name,
});

function visitWith(turns: Turn[], meds: Chart["medications"]) {
  const started = reduceVisit(IDLE_VISIT, { type: "start", id: "v1", record: byName("Maria Lindqvist") });
  const before = { ...started, turns };
  const after = setChart(before, { ...EMPTY_CHART, medications: meds });
  return { before, after };
}

describe("stampCaught (Req 13.1, 13.3, 13.4)", () => {
  it("measures from the audio end of the turn that named the drug", () => {
    const { before, after } = visitWith([turn(1, 8000), turn(2, 12000)], [med("ibuprofen", "t2")]);
    const out = stampCaught(before, after, 13600);
    expect(out.warningsShown.length).toBeGreaterThan(0); // interaction and allergy warnings
    expect(out.warningsShown.map((w) => w.caughtAfterMs)).toEqual(out.warningsShown.map(() => 1600));
  });

  it("uses the earliest turn that named the drug", () => {
    const { before, after } = visitWith([turn(1, 5000), turn(2, 9000)], [{ ...med("ibuprofen", "t2"), sourceTurnIds: ["t2", "t1"] }]);
    expect(stampCaught(before, after, 6000).warningsShown[0]!.caughtAfterMs).toBe(1000);
  });

  it("sets no figure when the drug came from no turn with an audio end", () => {
    const { before, after } = visitWith([turn(1, undefined)], [med("ibuprofen", "t1")]);
    expect(stampCaught(before, after, 9000).warningsShown[0]!.caughtAfterMs).toBeUndefined();
  });

  it("never goes below 0 and does not change a warning that was already shown", () => {
    const { before, after } = visitWith([turn(1, 5000)], [med("ibuprofen", "t1")]);
    const once = stampCaught(before, after, 4000);
    expect(once.warningsShown[0]!.caughtAfterMs).toBe(0);
    expect(stampCaught(once, setChart(once, once.chart), 99000).warningsShown[0]!.caughtAfterMs).toBe(0);
  });

  it("formats one decimal", () => {
    expect(formatCaught(1600)).toBe("caught 1.6 s after it was said");
    expect(formatCaught(-5)).toBe("caught 0.0 s after it was said");
  });
});

describe("stream audio clock (Req 13.1, 13.2)", () => {
  it("parseTurn takes the end of the last word and adds the connection's start on the clock", () => {
    const msg = { turn_order: 0, transcript: "hi", words: [{ start: 100, end: 400 }, { start: 450, end: 900 }] };
    expect(parseTurn(msg, 0)?.endMs).toBe(900);
    expect(parseTurn(msg, 1, 20000)?.endMs).toBe(20900);
    expect(parseTurn({ turn_order: 0, transcript: "hi", words: [] }, 0)?.endMs).toBeUndefined();
  });

  it("counts audio sent, and in replay runs at the replay speed from the stored turn end", () => {
    let wall = 0;
    const clock = new AudioClock(() => wall);
    clock.addMs(50);
    wall = 10_000;
    expect(clock.now()).toBe(50); // audio only
    clock.seek(2000, 4);
    wall = 10_500;
    expect(clock.now()).toBe(4000);
    clock.seek(100, 4); // never back
    expect(clock.now()).toBe(4000);
  });
});

describe("pipeline: time to catch for mic audio and replay (Req 13.1)", () => {
  async function setup(extractTurn: string, evidence: string) {
    const server = new FakeServer();
    const api = fakeApi({
      extract: (body) =>
        body.turnId === extractTurn
          ? { medications: [{ name: "ibuprofen", status: "planned", unchecked: false, sourceTurnIds: [extractTurn], evidence }] }
          : {},
    });
    let wall = 0;
    const store = createStore();
    const pipeline = createPipeline({ store, fetch: api.fn, connect: server.connect, sleep: async () => {}, terminateTimeoutMs: 20, wallMs: () => wall });
    await pipeline.loadClinic();
    pipeline.enterClinic();
    pipeline.scanCard(cardOf("Maria Lindqvist"));
    return { server, store, pipeline, advance: (ms: number) => (wall += ms) };
  }

  it("mic: counts the frames sent to the stream", async () => {
    const t = await setup("t0", "ibuprofen");
    const source = new FakeSource();
    await t.pipeline.begin({ source });
    for (let i = 0; i < 80; i++) source.onFrame!(new Uint8Array(1600)); // 80 x 50 ms = 4 s of audio
    t.server.last.emit({ type: "Turn", turn_order: 0, end_of_turn: true, transcript: "take ibuprofen", speaker_label: "A", words: [{ start: 500, end: 2400 }] });
    await t.pipeline.drain();
    const w = t.store.getState().visit.warningsShown;
    expect(w.length).toBeGreaterThan(0);
    expect(w.map((x) => x.caughtAfterMs)).toEqual(w.map(() => 1600)); // 4000 - 2400
  });

  it("replay: counts replay time from the stored turn end, including extraction wait", async () => {
    const t = await setup("t0", "ibuprofen");
    const replay = [{ id: "t0", order: 0, rawSpeakerLabel: "A", text: "take ibuprofen", startMs: 0, endMs: 2000 }];
    await t.pipeline.begin({ replay, demo: "visit-1" });
    for (let i = 0; i < 50 && t.store.getState().visit.warningsShown.length === 0; i++) await new Promise((r) => setTimeout(r, 0));
    const w = t.store.getState().visit.warningsShown;
    expect(w[0]!.caughtAfterMs).toBe(0); // wall clock did not move
    expect(t.store.getState().visit.state).toBe("listening");
  });
});

describe("card and note text (Req 13.5)", () => {
  const { before, after } = visitWith([turn(1, 8000)], [med("ibuprofen", "t1")]);
  const stamped = stampCaught(before, after, 9600);

  it("shows the sentence on the warning card", () => {
    render(<WarningBanner warnings={[{ ...stamped.warningsShown[0]! }]} />);
    expect(screen.getByRole("alert").textContent).toContain("caught 1.6 s after it was said");
  });

  it("shows no sentence when there is no figure", () => {
    const { caughtAfterMs: _c, ...plain } = stamped.warningsShown[0]!;
    render(<WarningBanner warnings={[plain]} />);
    expect(screen.getByRole("alert").textContent).not.toContain("caught");
  });

  it("puts it in the note's warnings and keeps it through render and parse", () => {
    const warnings = buildWarningsSection(stamped as Visit);
    expect(warnings[0]!.caughtAfterMs).toBe(1600);
    const note = { subjective: [], objective: [], assessment: [], plan: [], warnings, addenda: [] };
    const md = renderNote(note);
    expect(md).toContain("Caught 1.6 s after it was said");
    expect(parseNote(md)).toEqual(note);
  });
});
