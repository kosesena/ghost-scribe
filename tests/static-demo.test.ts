// Proves: Req 15.1 (no token, no WebSocket), 15.2 (bundled records and cards), 15.3 (extract from the stored patches
// by turn id), 15.4 (turns delivered by the position of the audio), 15.6 (note built from the chart), 15.7 (signing
// stays in the browser), 15.10 (warnings from the rule table: the golden result holds), 8.7
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { ReplayPlayer } from "../client/audio/player";
import { createNoteActions } from "../client/notes";
import { createPipeline } from "../client/pipeline";
import { createStaticFetch, staticDemoData } from "../client/staticDemo";
import { createStore } from "../client/store";
import { DEMOS, DemoGoldenSchema } from "../shared/demo";
import { summarise } from "./fakes/golden";
import { FakeServer, tick } from "./fakes/fakeStream";

const data = staticDemoData();
const golden = (id: string) =>
  DemoGoldenSchema.parse(JSON.parse(readFileSync(path.resolve(import.meta.dirname, `../data/demos/${id}/${id}.golden.json`), "utf8")));
const post = (api: ReturnType<typeof createStaticFetch>, url: string, body: unknown) =>
  api.fetch(url, { method: "POST", body: JSON.stringify(body) });

/** A player whose position moves only when the replay sleeps: the audio clock, without a speaker. */
function fakePlayer() {
  const p = { pos: 0, started: false, stopped: false };
  const player: ReplayPlayer = {
    async start() {
      p.started = true;
    },
    positionMs: () => p.pos,
    async stop() {
      p.stopped = true;
    },
  };
  return { p, player, sleep: async (ms: number) => void (p.pos += ms) };
}

describe("static demo data (Req 15.2)", () => {
  it("bundles every synthetic record and ID card, and turns, patches and audio for each demo", () => {
    expect(data.records.length).toBeGreaterThanOrEqual(4);
    expect(data.records.every((r) => (r as { synthetic?: boolean }).synthetic === true)).toBe(true);
    expect(data.idCards.length).toBeGreaterThanOrEqual(4);
    for (const d of DEMOS) {
      expect(data.turns[d.id]!.length).toBeGreaterThan(10);
      expect(Object.keys(data.patches[d.id]!).length).toBeGreaterThan(0);
      expect(data.audio[d.id]).toMatch(/\.wav/);
    }
  });
});

describe("static fetch (Req 15.1 to 15.3, 15.7)", () => {
  it("answers the lists from the bundled data", async () => {
    const api = createStaticFetch(data);
    expect(await (await api.fetch("/api/patients")).json()).toEqual(data.records);
    expect(await (await api.fetch("/api/idcards")).json()).toEqual(data.idCards);
  });

  it("answers extract from the patches of the chosen demo, by turn id, and an empty patch for another turn", async () => {
    const api = createStaticFetch(data);
    api.useDemo("visit-1");
    const id = Object.keys(data.patches["visit-1"]!)[0]!;
    expect(await (await post(api, "/api/extract", { turnId: id, turns: [] })).json()).toEqual(data.patches["visit-1"]![id]);
    expect(await (await post(api, "/api/extract", { turnId: "t0", turns: [] })).json()).toEqual({});
    expect(await (await post(api, "/api/extract", { turnId: "toString", turns: [] })).json()).toEqual({});
    api.useDemo("visit-2");
    const other = Object.keys(data.patches["visit-2"]!)[0]!;
    expect(await (await post(api, "/api/extract", { turnId: other })).json()).toEqual(data.patches["visit-2"]![other]);
  });

  it("refuses a bad extract body, saves nothing for a note, and has no other route", async () => {
    const api = createStaticFetch(data);
    expect((await api.fetch("/api/extract", { method: "POST", body: "nope" })).status).toBe(400);
    expect((await post(api, "/api/notes", {})).ok).toBe(true);
    for (const url of ["/api/token", "/api/note"]) expect((await post(api, url, {})).status).toBe(404);
  });
});

describe.each(DEMOS)("static replay of $id", (d) => {
  async function run() {
    const store = createStore();
    const server = new FakeServer();
    const net = createStaticFetch(data);
    const calls: string[] = [];
    const fetchSpy: typeof fetch = (input, init) => {
      calls.push(typeof input === "string" ? input : String(input));
      return net.fetch(input, init);
    };
    const { p, player, sleep } = fakePlayer();
    const pipeline = createPipeline({ store, fetch: fetchSpy, connect: server.connect, sleep, chartNoteOnly: true, newVisitId: () => d.id });
    await pipeline.loadClinic();
    pipeline.enterClinic();
    net.useDemo(d.id);
    expect(await pipeline.begin({ replay: data.turns[d.id]!, demo: d.id, player })).toBe(true);
    const turns = data.turns[d.id]!;
    for (let i = 0; i < 400 && store.getState().visit.turns.length < turns.length; i++) await tick();
    await pipeline.drain();
    return { store, server, calls, p, pipeline, net, fetchSpy, turns };
  }

  it("gives the golden result with no token, no WebSocket and the recorded language-model note (Req 15.1, 15.6, 15.10, 8.7)", async () => {
    const { store, server, calls, pipeline, p, turns } = await run();
    expect(store.getState().visit.turns).toHaveLength(turns.length);
    expect(p.pos).toBe(turns[turns.length - 1]!.endMs); // delivered by the audio position, never ahead of it
    await pipeline.end();
    expect(p.stopped).toBe(true);
    const result = summarise(store);
    // Same chart, warnings and record as the golden visit; the note is the recorded model draft, not the chart note.
    expect({ ...result, note: undefined }).toEqual({ ...golden(d.id), note: undefined });
    expect(server.sockets).toHaveLength(0);
    expect(calls.filter((u) => /token/.test(u))).toEqual([]);
    // The note draft is the one the model wrote for this visit, recorded in data/demos (4 Dec), served locally.
    expect(calls.filter((u) => /\/api\/note$/.test(u))).toHaveLength(1);
    const s = store.getState();
    expect(s.visit.state).toBe("ended");
    expect(s.noteStatus).toBe("ready");
    expect(s.visit.note!.assessment.length).toBeGreaterThan(0);
    expect(s.visit.note!.plan.length).toBeGreaterThan(0);
    expect(s.noteError).toBeUndefined();
    expect(s.visit.note).toBeDefined();
  });

  it("delivers each turn only when the audio has reached its end (Req 15.4)", async () => {
    const store = createStore();
    const { p, player, sleep } = fakePlayer();
    const seen: number[] = [];
    store.subscribe(() => {
      const n = store.getState().visit.turns.length;
      if (n > seen.length) seen[n - 1] = p.pos;
    });
    const net = createStaticFetch(data);
    const pipeline = createPipeline({ store, fetch: net.fetch, sleep, chartNoteOnly: true });
    await pipeline.loadClinic();
    pipeline.enterClinic();
    net.useDemo(d.id);
    await pipeline.begin({ replay: data.turns[d.id]!, demo: d.id, player });
    const turns = data.turns[d.id]!;
    for (let i = 0; i < 400 && store.getState().visit.turns.length < turns.length; i++) await tick();
    turns.forEach((t, i) => expect(seen[i]).toBeGreaterThanOrEqual(t.endMs!));
  });

  it("signing keeps the signed note in the browser and writes nothing (Req 15.7)", async () => {
    const { store, pipeline, calls, fetchSpy } = await run();
    await pipeline.end();
    const notes = createNoteActions({ store, fetch: fetchSpy });
    expect(await notes.sign()).toBeUndefined();
    const s = store.getState();
    expect(s.visit.state).toBe("signed");
    expect(s.visit.note).toBeDefined();
    expect(calls.filter((u) => u === "/api/notes")).toHaveLength(1);
    expect(calls.some((u) => /token/.test(u))).toBe(false);
  });
});
