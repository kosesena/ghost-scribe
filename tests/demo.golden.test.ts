// Proves: Req 8.1 (3 scripts, each with expected events), 8.2 and 8.5 (a demo goes through the same stream,
// extraction, chart, checks and note as a live visit), 8.4 (record opens by name, symptom with duration, an
// interaction warning, an allergy warning), 8.7 (golden file per demo, stub LLM), 8.8 (transcript-only replay, no
// WebSocket and no token), 4.7, 4.8, 5.7 (no chart item without a source), 6.9 (warnings from the rule table)
// Set UPDATE_GOLDEN=1 to rewrite the golden files from the current result. No network: a stub LLM answers from
// data/demos/visit-N/visit-N.patches.json.
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { createPipeline, type Pipeline } from "../client/pipeline";
import { createStore, selectRecord, selectWarnings, type Store } from "../client/store";
import {
  DEMOS,
  DemoGoldenSchema,
  DemoPatchesSchema,
  DemoTurnsSchema,
  parseScript,
  scriptToTurns,
  type DemoGolden,
  type DemoInfo,
} from "../shared/demo";
import { filterPatch } from "../shared/chart";
import { FakeServer, tick, turnMsg } from "./fakes/fakeStream";
import { FakeSource, fakeApi } from "./fakes/fakeApi";

const dir = path.resolve(import.meta.dirname, "../data/demos");
const file = (d: DemoInfo, ext: string) => path.join(dir, d.id, `${d.id}.${ext}`);
const load = (d: DemoInfo, ext: string): unknown => JSON.parse(readFileSync(file(d, ext), "utf8"));
const script = (d: DemoInfo) => parseScript(readFileSync(file(d, "script.md"), "utf8"));

/** Warnings each demo shows during the visit (Req 8.4). In visit 2 the doctor stops amoxicillin, so none remain. */
const SHOWN_RULES: Record<string, string[]> = {
  "visit-1": ["R01", "R08"],
  "visit-2": ["ALLERGY:penicillins"],
  "visit-3": ["R05"],
};
const FINAL_RULES: Record<string, string[]> = { ...SHOWN_RULES, "visit-2": [] };

function setup(d: DemoInfo) {
  const patches = DemoPatchesSchema.parse(load(d, "patches.json"));
  const server = new FakeServer();
  const sleeps: number[] = [];
  const api = fakeApi({ extract: (body: { turnId: string }) => patches[body.turnId] ?? {} }); // the stub LLM; the note call fails, so the fallback note is used
  const store = createStore();
  const pipeline = createPipeline({
    store,
    fetch: api.fn,
    connect: server.connect,
    sleep: async (ms) => void sleeps.push(ms),
    newVisitId: () => d.id,
    now: () => new Date("2026-01-01T10:00:00Z"),
    terminateTimeoutMs: 50,
    extractionBackoffMs: [1, 1, 1],
  });
  return { server, api, store, pipeline, sleeps };
}

/** The facts the golden file keeps (Req 8.7): names and values, never ids or times. */
function summarise(store: Store): DemoGolden {
  const s = store.getState();
  const { chart, note } = s.visit;
  const notes = (list: readonly { text: string }[] | undefined) => (list ?? []).map((x) => x.text);
  return {
    record: selectRecord(s)?.fullName ?? "",
    chart: {
      ...(chart.chiefComplaint ? { chiefComplaint: chart.chiefComplaint.text } : {}),
      symptoms: chart.symptoms.map((x) => ({ name: x.name, ...(x.duration ? { duration: x.duration } : {}) })),
      vitals: chart.vitals.map((x) => ({ kind: x.kind, value: x.value })),
      medications: chart.medications.map((m) => ({
        name: m.name,
        ...(m.canonical ? { canonical: m.canonical } : {}),
        ...(m.dose ? { dose: m.dose } : {}),
        status: m.status,
        unchecked: m.unchecked,
      })),
    },
    warnings: selectWarnings(s).map((w) => ({ kind: w.kind, severity: w.severity, ruleId: w.ruleId, drugs: w.drugs })),
    note: {
      subjective: notes(note?.subjective),
      objective: notes(note?.objective),
      plan: notes(note?.plan),
      warnings: (note?.warnings ?? []).map((w) => ({ ruleId: w.ruleId, stillOnPlan: w.stillOnPlan ?? false })),
    },
  };
}

/** Plays the script turns through a fake stream, as AssemblyAI would deliver them. */
async function runStream(d: DemoInfo) {
  const t = setup(d);
  const source = new FakeSource();
  await t.pipeline.loadClinic();
  t.pipeline.enterClinic();
  expect(await t.pipeline.begin({ source, demo: d.id })).toBe(true);
  for (const line of scriptToTurns(script(d))) {
    t.server.last.emit(turnMsg(line.order, true, line.text, line.rawSpeakerLabel));
    await t.pipeline.drain();
  }
  await t.pipeline.end();
  return t;
}

async function runReplay(d: DemoInfo) {
  const t = setup(d);
  const turns = DemoTurnsSchema.parse(load(d, "turns.json"));
  await t.pipeline.loadClinic();
  t.pipeline.enterClinic();
  expect(await t.pipeline.begin({ replay: turns, demo: d.id })).toBe(true);
  for (let i = 0; i < 200 && t.store.getState().visit.turns.length < turns.length; i++) await tick();
  await t.pipeline.drain();
  await t.pipeline.end();
  return { ...t, turns };
}

describe.each(DEMOS)("demo $id", (d) => {
  it("has a script of doctor and patient lines, 60 to 90 seconds long, where the patient names the record (Req 8.1, 8.4)", () => {
    const lines = script(d);
    expect(lines[0]?.speaker).toBe("doctor");
    expect(lines.length).toBeGreaterThanOrEqual(12);
    expect(lines.filter((l) => l.speaker === "patient").length).toBeGreaterThanOrEqual(5);
    expect(lines.find((l) => l.speaker === "patient")?.text).toContain(d.patient);
    const turns = scriptToTurns(lines);
    const last = turns[turns.length - 1]!;
    const seconds = (last.startMs + (last.text.split(/\s+/).length / 2.6) * 1000) / 1000;
    expect(seconds).toBeGreaterThanOrEqual(60);
    expect(seconds).toBeLessThanOrEqual(90);
  });

  it("keeps turns.json in step with the script (Req 8.8)", () => {
    expect(DemoTurnsSchema.parse(load(d, "turns.json"))).toEqual(scriptToTurns(script(d)));
  });

  it("has stub answers that quote what was said: nothing is dropped (Req 4.7, 4.8)", () => {
    const patches = DemoPatchesSchema.parse(load(d, "patches.json"));
    const turns = scriptToTurns(script(d)).map((t) => ({
      id: t.id,
      order: t.order,
      speaker: t.rawSpeakerLabel === "A" ? ("doctor" as const) : ("patient" as const),
      rawSpeakerLabel: t.rawSpeakerLabel,
      text: t.text,
      startMs: t.startMs,
      extraction: "done" as const,
    }));
    for (const [id, patch] of Object.entries(patches)) {
      expect(turns.some((t) => t.id === id), `${id} is a turn`).toBe(true);
      expect(filterPatch(patch, turns).dropped, id).toEqual([]);
    }
  });

  it("gives the golden result through the stream pipeline, and every chart item has a source (Req 8.2, 8.5, 8.7, 5.7)", async () => {
    const { store, server, api } = await runStream(d);
    const result = summarise(store);
    if (process.env["UPDATE_GOLDEN"]) writeFileSync(file(d, "golden.json"), `${JSON.stringify(result, null, 2)}\n`);
    expect(result).toEqual(DemoGoldenSchema.parse(load(d, "golden.json")));

    const s = store.getState();
    expect(s.visit.demo).toBe(d.id);
    expect(s.visit.state).toBe("ended");
    expect(result.record).toBe(d.patient); // opened by name (Req 8.4)
    expect(s.dropped).toEqual([]);
    expect(result.chart.symptoms.some((x) => x.duration)).toBe(true); // a symptom with duration (Req 8.4)
    const ids = new Set(s.visit.turns.map((t) => t.id));
    const { chart } = s.visit;
    const items = [...(chart.chiefComplaint ? [chart.chiefComplaint] : []), ...chart.symptoms, ...chart.vitals, ...chart.medications];
    expect(items.length).toBeGreaterThan(0);
    for (const item of items) {
      expect(item.sourceTurnIds.length).toBeGreaterThan(0);
      expect(item.sourceTurnIds.every((id) => ids.has(id))).toBe(true);
    }
    // Warnings come from the rule table (Req 6.9), the ones this demo is meant to show (Req 8.4).
    expect(result.warnings.map((w) => w.ruleId)).toEqual(FINAL_RULES[d.id]);
    expect(s.visit.warningsShown.map((w) => w.ruleId).sort()).toEqual(SHOWN_RULES[d.id]);
    // The stub saw the extraction requests of the stream path.
    expect(api.count("/api/extract")).toBeGreaterThanOrEqual(scriptToTurns(script(d)).length);
    expect(server.sockets).toHaveLength(1);
  });

  it("gives the same golden result from the transcript-only replay, with no WebSocket and no token (Req 8.8)", async () => {
    const { store, server, api, sleeps, turns } = await runReplay(d);
    expect(summarise(store)).toEqual(DemoGoldenSchema.parse(load(d, "golden.json")));
    expect(server.sockets).toHaveLength(0);
    expect(api.count("/api/token")).toBe(0);
    // Original pace: the waits add up to the time of the last turn.
    expect(sleeps.reduce((a, b) => a + b, 0)).toBe(turns[turns.length - 1]!.startMs - turns[0]!.startMs);
    expect(store.getState().visit.demo).toBe(d.id);
  });
});

describe("demo replay speed", () => {
  it("plays faster when asked (Req 8.3, 8.8)", async () => {
    const d = DEMOS[0]!;
    const t = setup(d);
    const turns = DemoTurnsSchema.parse(load(d, "turns.json"));
    await t.pipeline.loadClinic();
    t.pipeline.enterClinic();
    await (t.pipeline as Pipeline).begin({ replay: turns, speed: 4, demo: d.id });
    for (let i = 0; i < 200 && t.store.getState().visit.turns.length < turns.length; i++) await tick();
    const total = t.sleeps.reduce((a, b) => a + b, 0);
    expect(total).toBeCloseTo((turns[turns.length - 1]!.startMs - turns[0]!.startMs) / 4, 3);
  });
});
