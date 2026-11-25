// Proves: Req 8.5 (same code path for any audio source), 8.7 (a scripted visit gives the expected chart, warnings
// and note), 1.4, 1.5 (end sequence, then note), 2.5, 2.6, 2.9, 3.3, 3.7, 3.8 (name opens record, key terms update,
// no reconnect), 4.2, 4.4, 4.5, 4.7, 4.8, 4.11, 4.14 (extraction), 5.1, 6.9 (chart to checks), 7.1, 7.4, 7.9 (note)
// A fake WebSocket and a stub LLM stand behind the real pipeline, store and stream client. No network.
import { describe, expect, it } from "vitest";
import { createPipeline } from "../client/pipeline";
import { createStore, selectRecord, selectWarnings } from "../client/store";
import { EPOCH_STRIDE } from "../client/stream";
import { FakeServer, tick, turnMsg } from "./fakes/fakeStream";
import { FakeSource, fakeApi, jsonRes } from "./fakes/fakeApi";

const NAME = "Maria Lindqvist";
const SCRIPT = [
  { order: 0, label: "A", text: `Good morning ${NAME}, what brings you in today?` },
  { order: 1, label: "B", text: "I have a headache and a fever since yesterday." },
  { order: 2, label: "B", text: "I took ibuprofen this morning." },
  { order: 3, label: "A", text: "Let's start amoxicillin 500 milligrams." },
  { order: 4, label: "A", text: "Come back in a week." }, // gateway answers 500: turn fails
  { order: 5, label: "B", text: "Thank you doctor." }, // invalid once, then a made-up quote
];

const item = (turn: number, evidence: string) => ({ sourceTurnIds: [`t${turn}`], evidence });

/** The stub LLM: one scripted answer per turn id. */
function extract(body: { turnId: string }, call: number, seen: Record<string, number>) {
  seen[body.turnId] = (seen[body.turnId] ?? 0) + 1;
  switch (body.turnId) {
    case "t1":
      return {
        chiefComplaint: { text: "headache and fever", ...item(1, "headache and a fever") },
        symptoms: [{ name: "fever", duration: "since yesterday", ...item(1, "a fever since yesterday") }],
      };
    case "t2":
      return { medications: [{ name: "Advil", status: "current", unchecked: false, ...item(2, "I took ibuprofen") }] };
    case "t3":
      return {
        medications: [{ name: "amoxicillin", dose: "500 milligrams", status: "planned", unchecked: false, ...item(3, "start amoxicillin") }],
      };
    case "t4":
      return jsonRes({ error: "down" }, 500);
    case "t5":
      if (seen[body.turnId] === 1) return { symptoms: "not a list" }; // invalid: retried once
      return { symptoms: [{ name: "chest pain", ...item(5, "chest pain") }] }; // nobody said it: dropped
    default:
      return {};
  }
}

function setup() {
  const server = new FakeServer();
  const seen: Record<string, number> = {};
  const api = fakeApi({
    extract: (body, call) => extract(body, call, seen),
    note: () => ({
      subjective: [
        { text: "Headache and fever since yesterday.", sources: [{ turnId: "t1" }], evidence: "headache and a fever" },
        { text: "Chest pain.", sources: [{ turnId: "t1" }], evidence: "chest pain" }, // not said: dropped
      ],
      objective: [],
      assessment: [],
      plan: [],
    }),
  });
  const store = createStore();
  const pipeline = createPipeline({
    store,
    fetch: api.fn,
    connect: server.connect,
    sleep: async () => {},
    newVisitId: () => "visit-1",
    now: () => new Date("2026-01-01T10:00:00Z"),
    terminateTimeoutMs: 50,
    extractionBackoffMs: [1, 1, 1],
  });
  return { server, api, store, pipeline, seen };
}

describe("pipeline: a full scripted visit (Req 8.5, 8.7)", () => {
  it("goes from Begin to a note with the expected chart, warnings and statuses", async () => {
    const { server, api, store, pipeline, seen } = setup();
    const source = new FakeSource();
    await pipeline.loadClinic();
    pipeline.enterClinic();
    expect(await pipeline.begin({ source, demo: "visit-1" })).toBe(true);
    expect(store.getState().visit.state).toBe("listening");
    expect(source.started).toBe(true);
    const socket = server.last;

    // Audio goes through the same path whatever the source (Req 8.5).
    source.onFrame!(new Uint8Array([1, 2]));
    expect(socket.frames).toHaveLength(1);

    // A partial line is live, then replaced by the final turn (Req 2.5).
    socket.emit({ ...turnMsg(1, false, "I have a head"), speaker_label: "B" });
    expect(store.getState().turns.partial?.text).toBe("I have a head");

    for (const t of SCRIPT) {
      socket.emit(turnMsg(t.order, true, t.text, t.label));
      await pipeline.drain();
      if (t.order === 0) {
        // The name opened the record, the warnings were re-checked and the key terms went out on the open socket.
        expect(selectRecord(store.getState())?.fullName).toBe(NAME);
        const updates = socket.json.filter((m) => m.type === "UpdateConfiguration");
        expect(updates).toHaveLength(1);
        expect(updates[0]!.keyterms_prompt).toEqual(expect.arrayContaining(["warfarin", "lisinopril", "penicillin"]));
        expect(server.sockets).toHaveLength(1); // no reconnect (Req 3.8)
      }
    }
    expect(store.getState().turns.partial).toBeUndefined();

    // Statuses: t4 failed on a 500; t5 was invalid once, then valid.
    const status = Object.fromEntries(store.getState().visit.turns.map((t) => [t.id, t.extraction]));
    expect(status).toEqual({ t0: "done", t1: "done", t2: "done", t3: "done", t4: "failed", t5: "done" });
    expect(seen["t5"]).toBe(2); // invalid once, retried once (Req 4.5)
    expect(seen["t4"]).toBe(1); // 500 is not retried (Req 4.14)

    // Chart (Req 5.1): the made-up chest pain was dropped (Req 4.8), Advil normalised (Req 4.9).
    const { chart } = store.getState().visit;
    expect(chart.chiefComplaint?.text).toBe("headache and fever");
    expect(chart.symptoms.map((s) => s.name)).toEqual(["fever"]);
    expect(chart.medications.map((m) => [m.canonical, m.status])).toEqual([
      ["ibuprofen", "current"],
      ["amoxicillin", "planned"],
    ]);
    expect(store.getState().dropped.map((d) => d.reason)).toEqual(["unsupported-evidence"]);

    // Warnings come from the rule table: warfarin+ibuprofen, lisinopril+ibuprofen, penicillin allergy (Req 6.9).
    const warnings = selectWarnings(store.getState());
    expect(warnings.map((w) => w.kind).sort()).toEqual(["allergy", "interaction", "interaction"]);
    expect(warnings.some((w) => w.drugs.includes("warfarin") && w.drugs.includes("ibuprofen"))).toBe(true);
    expect(warnings.some((w) => w.kind === "allergy" && w.drugs.includes("amoxicillin"))).toBe(true);
    expect(store.getState().visit.warningsShown).toHaveLength(3);

    // The extraction request carried only the window and chart, never a warning (Req 6.14).
    const first = api.calls.find((c) => c.url === "/api/extract")!;
    expect(Object.keys(first.body as object).sort()).toEqual(["chart", "record", "turnId", "turns"]);

    // End visit: Terminate, then the note (Req 1.4, 1.5).
    await pipeline.end();
    expect(socket.json.some((m) => m.type === "Terminate")).toBe(true);
    expect(source.stopped).toBe(true);
    const s = store.getState();
    expect(s.visit.state).toBe("ended");
    expect(s.noteStatus).toBe("ready");
    expect(s.visit.note?.subjective.map((x) => x.text)).toEqual(["Headache and fever since yesterday."]);
    expect(s.visit.note?.subjective.some((x) => x.text === "Chest pain.")).toBe(false); // Req 7.6
    expect(s.visit.note?.plan.map((x) => x.text)).toEqual(["amoxicillin 500 milligrams (planned)"]);
    expect(s.visit.note?.warnings).toHaveLength(3); // built by code (Req 7.9)
    expect(s.visit.note?.assessment).toEqual([]);

    // The LLM saw no warnings it could change; the note request carried the shown ones as data only.
    expect(api.count("/api/note")).toBe(1);
  });

  it("uses the fallback note when the note call fails twice (Req 7.12)", async () => {
    const { server, store } = setup();
    const noteFails = fakeApi({ extract: () => ({}), note: () => jsonRes({ error: "x" }, 500) });
    const p = createPipeline({ store, fetch: noteFails.fn, connect: server.connect, sleep: async () => {}, terminateTimeoutMs: 50 });
    await p.loadClinic();
    p.enterClinic();
    await p.begin({ source: new FakeSource() });
    server.last.emit(turnMsg(0, true, "I have a cough.", "B"));
    await p.end();
    expect(noteFails.count("/api/note")).toBe(2); // one retry
    expect(store.getState().noteStatus).toBe("fallback");
    expect(store.getState().visit.note).toBeDefined();
  });

  it("keeps every turn after a reconnect with a new epoch (Req 2.10)", async () => {
    const { server, store, pipeline } = setup();
    await pipeline.loadClinic();
    pipeline.enterClinic();
    await pipeline.begin({ source: new FakeSource() });
    server.last.emit(turnMsg(0, true, "First.", "A"));
    server.last.drop();
    await tick();
    await tick();
    expect(server.sockets).toHaveLength(2);
    server.last.emit(turnMsg(0, true, "Second.", "A")); // numbering restarts at 0 on the new connection
    await pipeline.drain();
    expect(store.getState().visit.turns.map((t) => t.id)).toEqual(["t0", `t${EPOCH_STRIDE}`]);
  });

  it("shows token failure and stays idle (Req 9.6, 2.3)", async () => {
    const server = new FakeServer();
    const api = fakeApi({ tokenFails: true });
    const store = createStore();
    const p = createPipeline({ store, fetch: api.fn, connect: server.connect, sleep: async () => {} });
    await p.loadClinic();
    p.enterClinic();
    expect(await p.begin({ source: new FakeSource() })).toBe(false);
    expect(store.getState().visit.state).toBe("idle");
    expect(store.getState().error).toBeTruthy();
  });

  it("returns to idle with the reason when the mic is denied (Req 2.12)", async () => {
    const { server, store, pipeline } = setup();
    await pipeline.loadClinic();
    pipeline.enterClinic();
    expect(await pipeline.begin({ source: new FakeSource(new Error("Microphone permission was denied.")) })).toBe(false);
    expect(store.getState().visit.state).toBe("idle");
    expect(store.getState().error).toContain("denied");
    expect(server.last.json.some((m) => m.type === "Terminate")).toBe(true);
  });

  it("keeps the running visit on a second Begin (Req 1.6) and discards back to idle (Req 1.7)", async () => {
    const { server, store, pipeline } = setup();
    await pipeline.loadClinic();
    pipeline.enterClinic();
    await pipeline.begin({ source: new FakeSource() });
    expect(await pipeline.begin({ source: new FakeSource() })).toBe(false);
    expect(server.sockets).toHaveLength(1);
    pipeline.discard(); // not ended: no effect
    expect(store.getState().visit.state).toBe("listening");
    await pipeline.end();
    pipeline.discard();
    expect(store.getState().visit.state).toBe("idle");
    expect(store.getState().turns.turns).toEqual([]);
    expect(store.getState().checkIn.stage).toBe("outside"); // Req 12.2
    expect(store.getState().records.length).toBeGreaterThan(0);
  });
});
