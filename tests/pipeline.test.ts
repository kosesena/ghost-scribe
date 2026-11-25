// Proves: Req 4.2, 4.4, 4.5, 4.11, 4.12, 4.13, 4.14 (extraction queue: window, validation, retry once, 429 back-off,
// failed marking, always moves on), 3.3, 3.4, 3.5, 3.8 (name fallback and choice), 12.2, 12.5, 12.7, 12.12 (check-in
// wiring: no LLM, no request beyond the clinic lists, no effect on a running visit), 3.10, 12.9 (list load errors)
import { describe, expect, it } from "vitest";
import { ExtractionQueue, createPipeline, type ExtractionDeps } from "../client/pipeline";
import { createStore, selectRecord } from "../client/store";
import { buildGreeting } from "../shared/checkin";
import type { Chart, ChartPatch, Turn } from "../shared/schema";
import { EMPTY_CHART } from "../shared/chart";
import { FakeServer, turnMsg } from "./fakes/fakeStream";
import { FakeSource, ID_CARDS, PATIENTS, byName, cardOf, fakeApi, jsonRes } from "./fakes/fakeApi";

const turn = (n: number, text = `turn ${n}`): Turn => ({
  id: `t${n}`,
  order: n,
  speaker: "doctor",
  rawSpeakerLabel: "A",
  text,
  startMs: 0,
  extraction: "pending",
});

function queueSetup(responses: (call: number, body: any) => Response | Promise<Response>, nTurns = 10) {
  const turns = Array.from({ length: nTurns }, (_, i) => turn(i));
  const bodies: any[] = [];
  const sleeps: number[] = [];
  const status: Record<string, string> = {};
  const patches: ChartPatch[] = [];
  const deps: ExtractionDeps = {
    fetch: (async (_u: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      bodies.push(body);
      return responses(bodies.length, body);
    }) as typeof fetch,
    sleep: async (ms) => void sleeps.push(ms),
    context: () => ({ turns, chart: EMPTY_CHART as Chart }),
    onStatus: (id, s) => (status[id] = s),
    onPatch: (p) => patches.push(p),
  };
  return { queue: new ExtractionQueue(deps), bodies, sleeps, status, patches, turns };
}

describe("ExtractionQueue (Req 4.2, 4.4, 4.5, 4.11 to 4.14)", () => {
  it("sends the turn with the six turns before it and the chart (Req 4.2)", async () => {
    const q = queueSetup(() => jsonRes({}));
    q.queue.enqueue(q.turns[8]!);
    await q.queue.drain();
    expect(q.bodies[0].turns.map((t: any) => t.id)).toEqual(["t2", "t3", "t4", "t5", "t6", "t7", "t8"]);
    expect(q.bodies[0].turnId).toBe("t8");
    expect(q.bodies[0].chart).toEqual(EMPTY_CHART);
    expect(q.status["t8"]).toBe("done");
  });

  it("shows a turn as updating while its call is pending (Req 4.12)", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const q = queueSetup(async () => (await gate, jsonRes({})));
    q.queue.enqueue(q.turns[0]!);
    await Promise.resolve();
    await Promise.resolve();
    expect(q.status["t0"]).toBe("pending");
    release();
    await q.queue.drain();
    expect(q.status["t0"]).toBe("done");
  });

  it("processes one turn at a time in turn order, whatever the arrival order (Req 4.11)", async () => {
    const order: string[] = [];
    const q = queueSetup((_n, body) => (order.push(body.turnId), jsonRes({})));
    for (const i of [3, 1, 2, 0]) q.queue.enqueue(q.turns[i]!);
    await q.queue.drain();
    expect(order).toEqual(["t0", "t1", "t2", "t3"]);
  });

  it("ignores a turn delivered twice", async () => {
    const q = queueSetup(() => jsonRes({}));
    q.queue.enqueue(q.turns[0]!);
    q.queue.enqueue(q.turns[0]!);
    await q.queue.drain();
    expect(q.bodies).toHaveLength(1);
  });

  it("retries once with the validation error, then marks failed and moves on (Req 4.5)", async () => {
    const q = queueSetup((_n, body) => (body.turnId === "t0" ? jsonRes({ symptoms: 5 }) : jsonRes({})));
    q.queue.enqueue(q.turns[0]!);
    q.queue.enqueue(q.turns[1]!);
    await q.queue.drain();
    expect(q.bodies.filter((b) => b.turnId === "t0")).toHaveLength(2);
    expect(q.bodies[1].validationError).toContain("symptoms");
    expect(q.status).toEqual({ t0: "failed", t1: "done" });
    expect(q.patches).toHaveLength(1); // the invalid answer never reached the chart (Req 4.4)
  });

  it("treats a non-JSON answer as invalid", async () => {
    const q = queueSetup(() => new Response("oops", { status: 200 }));
    q.queue.enqueue(q.turns[0]!);
    await q.queue.drain();
    expect(q.bodies).toHaveLength(2);
    expect(q.status["t0"]).toBe("failed");
  });

  it("waits Retry-After on 429 and tries again, without dropping the turn (Req 4.13)", async () => {
    const q = queueSetup((n) => (n < 3 ? new Response("", { status: 429, headers: { "Retry-After": "7" } }) : jsonRes({})));
    q.queue.enqueue(q.turns[0]!);
    await q.queue.drain();
    expect(q.sleeps).toEqual([7000, 7000]);
    expect(q.status["t0"]).toBe("done");
  });

  it("uses a growing default back-off, and gives up after 3 retries (Req 4.13)", async () => {
    const q = queueSetup(() => new Response("", { status: 429 }));
    q.queue.enqueue(q.turns[0]!);
    await q.queue.drain();
    expect(q.bodies).toHaveLength(4);
    expect(q.sleeps).toEqual([1000, 2000, 4000]);
    expect(q.status["t0"]).toBe("failed");
  });

  it("marks failed on 5xx and on a network error, and keeps going (Req 4.14)", async () => {
    const q = queueSetup((n) => {
      if (n === 1) return new Response("", { status: 503 });
      if (n === 2) throw new TypeError("network");
      return jsonRes({});
    });
    for (const i of [0, 1, 2]) q.queue.enqueue(q.turns[i]!);
    await q.queue.drain();
    expect(q.status).toEqual({ t0: "failed", t1: "failed", t2: "done" });
    expect(q.bodies).toHaveLength(3); // no retry for 5xx or network
  });

  it("drops items with no verbatim source before they reach the chart (Req 4.7, 4.8)", async () => {
    const q = queueSetup(() =>
      jsonRes({
        symptoms: [
          { name: "cough", sourceTurnIds: ["t0"], evidence: "turn 0" },
          { name: "pain", sourceTurnIds: ["t0"], evidence: "never said" },
          { name: "rash", sourceTurnIds: ["t99"], evidence: "turn 0" },
        ],
      }),
    );
    q.queue.enqueue(q.turns[0]!);
    await q.queue.drain();
    expect(q.patches[0]!.symptoms?.map((s) => s.name)).toEqual(["cough"]);
  });
});

// ---------------------------------------------------------------- name fallback (8.2)

async function started(opts: Parameters<typeof fakeApi>[0] = {}, name?: string) {
  const server = new FakeServer();
  const api = fakeApi(opts);
  const store = createStore();
  const pipeline = createPipeline({ store, fetch: api.fn, connect: server.connect, sleep: async () => {}, terminateTimeoutMs: 20 });
  await pipeline.loadClinic();
  pipeline.enterClinic();
  if (name) {
    pipeline.scanCard(cardOf(name));
  }
  await pipeline.begin({ source: new FakeSource() });
  return { server, api, store, pipeline };
}

describe("name fallback wiring (Req 3.3, 3.4, 3.5, 3.8)", () => {
  it("opens one record on a unique name, then ignores other names", async () => {
    const { server, store, pipeline } = await started();
    server.last.emit(turnMsg(0, true, "Hello Henrik Vance", "A"));
    await pipeline.drain();
    expect(selectRecord(store.getState())?.id).toBe(byName("Henrik Vance").id);
    server.last.emit(turnMsg(1, true, "Is Maria Lindqvist your sister?", "A"));
    await pipeline.drain();
    expect(selectRecord(store.getState())?.id).toBe(byName("Henrik Vance").id); // Req 3.5
    expect(server.last.json.filter((m) => m.type === "UpdateConfiguration")).toHaveLength(1);
  });

  it("shows a choice on an ambiguous name and opens nothing (Req 3.4)", async () => {
    const twin = { ...byName("Maria Lindqvist"), id: "x", idNumber: "SYN-5000", fullName: "Anna Lindqvist" };
    const { server, store, pipeline } = await started({ patients: () => jsonRes([...PATIENTS, twin]) });
    server.last.emit(turnMsg(0, true, "Mrs Lindqvist, please sit down", "A"));
    await pipeline.drain();
    expect(store.getState().visit.record).toBeUndefined();
    expect(store.getState().choices).toHaveLength(2);
    pipeline.chooseRecord("x"); // the doctor picks (Req 3.4)
    expect(store.getState().visit.record?.id).toBe("x");
    expect(store.getState().choices).toBeUndefined();
    expect(server.last.json.filter((m) => m.type === "UpdateConfiguration")).toHaveLength(1);
  });

  it("lets the doctor change the patient after a record is open (Req 3.5)", async () => {
    const { server, store, pipeline } = await started();
    server.last.emit(turnMsg(0, true, "Hello Henrik Vance", "A"));
    pipeline.chooseRecord(byName("Maria Lindqvist").id);
    expect(store.getState().visit.record?.fullName).toBe("Maria Lindqvist");
    expect(store.getState().visit.record?.id).not.toBe(byName("Henrik Vance").id);
  });
});

// ---------------------------------------------------------------- check-in (8.6)

describe("check-in wiring (Req 12.2, 12.5, 12.7, 12.12)", () => {
  async function clinic(opts: Parameters<typeof fakeApi>[0] = {}) {
    const api = fakeApi(opts);
    const store = createStore();
    const pipeline = createPipeline({ store, fetch: api.fn, connect: new FakeServer().connect, sleep: async () => {} });
    await pipeline.loadClinic();
    return { api, store, pipeline };
  }

  it("makes no LLM, token or note request: only the two clinic lists are fetched", async () => {
    const { api, store, pipeline } = await clinic();
    pipeline.enterClinic();
    pipeline.openScan();
    pipeline.scanCard(cardOf("Maria Lindqvist"));
    pipeline.notThisPatient();
    pipeline.scanCard(ID_CARDS.find((c) => c.idNumber === "SYN-9999")!);
    pipeline.chooseCheckIn(byName("Henrik Vance").id);
    expect(api.calls.map((c) => c.url).sort()).toEqual(["/api/idcards", "/api/patients"]);
    expect(store.getState().checkIn.checkedIn).toBe(byName("Henrik Vance").id);
  });

  it("opens the record on a match, with Kiro's line from the record (Req 12.5, 12.7)", async () => {
    const { store, pipeline } = await clinic();
    expect(store.getState().checkIn.stage).toBe("outside");
    pipeline.enterClinic();
    pipeline.openScan();
    expect(store.getState().checkIn.scanning).toBe(true);
    pipeline.scanCard(cardOf("Tomas Okafor"));
    const s = store.getState();
    expect(selectRecord(s)?.fullName).toBe("Tomas Okafor");
    const r = byName("Tomas Okafor");
    expect(buildGreeting(s.checkIn)).toBe(`Welcome, ${r.fullName}. ${r.appointment.doctor}, ${r.appointment.room}.`);
  });

  it("offers a choice for a card that matches nobody, and 'Not this patient' detaches (Req 12.5)", async () => {
    const { store, pipeline } = await clinic();
    pipeline.enterClinic();
    pipeline.scanCard(ID_CARDS.find((c) => c.idNumber === "SYN-9999")!);
    expect(store.getState().checkIn.result?.kind).toBe("none");
    expect(selectRecord(store.getState())).toBeUndefined();
    pipeline.scanCard(cardOf("Priya Nandakumar"));
    expect(selectRecord(store.getState())?.fullName).toBe("Priya Nandakumar");
    pipeline.notThisPatient();
    expect(selectRecord(store.getState())).toBeUndefined();
    expect(store.getState().checkIn.checkedIn).toBeUndefined();
  });

  it("does not start a visit before Enter the clinic (Req 12.2)", async () => {
    const { store, pipeline } = await clinic();
    expect(await pipeline.begin({ source: new FakeSource() })).toBe(false);
    expect(store.getState().visit.state).toBe("idle");
  });

  it("starts the visit with the checked-in record and builds key terms from it (Req 12.5, 2.9)", async () => {
    const { server, store } = await started({}, "Maria Lindqvist");
    const s = store.getState();
    expect(s.visit.record?.fullName).toBe("Maria Lindqvist");
    expect(s.keyTerms).toEqual(expect.arrayContaining(["warfarin", "lisinopril", "penicillin"]));
    expect(new URL(server.last.url).searchParams.get("keyterms_prompt")).toContain("warfarin");
    expect(s.visit.warningsShown).toEqual([]); // the record alone has no pair
    server.last.emit(turnMsg(0, true, "This is Henrik Vance", "A")); // later name matches ignored (Req 3.5)
    expect(store.getState().visit.record?.fullName).toBe("Maria Lindqvist");
  });

  it("changes nothing in a running visit when check-in actions arrive (Req 12.12)", async () => {
    const { store, pipeline } = await started({}, "Maria Lindqvist");
    const before = store.getState();
    pipeline.scanCard(cardOf("Henrik Vance"));
    pipeline.notThisPatient();
    pipeline.openScan();
    const after = store.getState();
    expect(after.visit).toBe(before.visit);
    expect(after.turns).toBe(before.turns);
  });
});

describe("clinic data errors (Req 3.10, 12.9)", () => {
  it("refuses Begin when the records fail, and names the file and field (Req 3.10)", async () => {
    const bad = jsonRes({ error: "invalid record", file: "p2.json", field: "allergies" }, 500);
    const api = fakeApi({ patients: () => bad });
    const store = createStore();
    const pipeline = createPipeline({ store, fetch: api.fn, connect: new FakeServer().connect, sleep: async () => {} });
    await pipeline.loadClinic();
    pipeline.enterClinic();
    expect(store.getState().recordsError).toContain("p2.json");
    expect(store.getState().recordsError).toContain("allergies");
    expect(await pipeline.begin({ source: new FakeSource() })).toBe(false);
    expect(store.getState().visit.state).toBe("idle");
    expect(store.getState().error).toContain("p2.json");
    expect(api.count("/api/token")).toBe(0);
  });

  it("hides cards but still starts a visit when only the cards fail (Req 12.9)", async () => {
    const api = fakeApi({ idcards: () => jsonRes({ error: "bad card", file: "c.json", field: "idNumber" }, 500) });
    const store = createStore();
    const server = new FakeServer();
    const pipeline = createPipeline({ store, fetch: api.fn, connect: server.connect, sleep: async () => {} });
    await pipeline.loadClinic();
    pipeline.enterClinic();
    expect(store.getState().idCards).toEqual([]);
    expect(store.getState().idCardsError).toContain("c.json");
    expect(await pipeline.begin({ source: new FakeSource() })).toBe(true);
    server.last.emit(turnMsg(0, true, "Hello Henrik Vance", "A")); // name fallback still works
    expect(store.getState().visit.record?.fullName).toBe("Henrik Vance");
  });
});
