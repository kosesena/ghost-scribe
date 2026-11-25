// Proves: Req 4.11 (the final chart equals the chart built by applying patches in turn order, for any arrival order
// and any response timing, through the real extraction queue), 12.12 and 12.1 (check-in actions never change a
// running visit, its transcript, chart or warnings, through the real pipeline)
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { ExtractionQueue, createPipeline } from "../client/pipeline";
import { createStore } from "../client/store";
import { EMPTY_CHART, mergeChart } from "../shared/chart";
import type { Chart, ChartPatch, Turn } from "../shared/schema";
import { FakeServer, turnMsg } from "./fakes/fakeStream";
import { FakeSource, ID_CARDS, PATIENTS, fakeApi, jsonRes } from "./fakes/fakeApi";

const turn = (n: number): Turn => ({
  id: `t${n}`, order: n, speaker: "doctor", rawSpeakerLabel: "A", text: `says value ${n}`, startMs: 0, extraction: "pending",
});
const patchFor = (n: number): ChartPatch => ({
  symptoms: [{ name: "pain", duration: `d${n}`, sourceTurnIds: [`t${n}`], evidence: `value ${n}` }],
});

describe("extraction queue order (Req 4.11)", () => {
  it("gives the chart of patches applied in turn order for any arrival order and timing", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.shuffledSubarray([0, 1, 2, 3, 4, 5], { minLength: 1 }),
        fc.array(fc.integer({ min: 0, max: 5 }), { minLength: 6, maxLength: 6 }),
        async (arrival, delays) => {
          const turns = [0, 1, 2, 3, 4, 5].map(turn);
          let chart: Chart = EMPTY_CHART;
          const applied: number[] = [];
          const queue = new ExtractionQueue({
            fetch: (async (_u: RequestInfo | URL, init?: RequestInit) => {
              const id = JSON.parse(String(init?.body)).turnId as string;
              const n = Number(id.slice(1));
              for (let i = 0; i < delays[n]!; i++) await Promise.resolve(); // any response timing
              return jsonRes(patchFor(n));
            }) as typeof fetch,
            sleep: async () => {},
            context: () => ({ turns, chart }),
            onStatus: () => {},
            onPatch: (p) => {
              applied.push(Number(p.symptoms![0]!.sourceTurnIds[0]!.slice(1)));
              chart = mergeChart(chart, p);
            },
          });
          for (const n of arrival) queue.enqueue(turns[n]!);
          await queue.drain();
          const inOrder = [...arrival].sort((a, b) => a - b);
          expect(applied).toEqual(inOrder);
          const expected = inOrder.reduce((c, n) => mergeChart(c, patchFor(n)), EMPTY_CHART as Chart);
          expect(chart).toEqual(expected);
        },
      ),
      { numRuns: 60 },
    );
  });
});

describe("check-in does not touch a running visit (Req 12.12, 12.1)", () => {
  type Act = "enter" | "openScan" | "notThisPatient" | { scan: number } | { choose: number };
  const act: fc.Arbitrary<Act> = fc.oneof(
    fc.constantFrom<Act>("enter", "openScan", "notThisPatient"),
    fc.integer({ min: 0, max: ID_CARDS.length - 1 }).map((scan) => ({ scan })),
    fc.integer({ min: 0, max: PATIENTS.length - 1 }).map((choose) => ({ choose })),
  );

  it("leaves visit, transcript, chart and warnings unchanged for any check-in action sequence", async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(act, { maxLength: 12 }), async (actions) => {
        const server = new FakeServer();
        const api = fakeApi({
          extract: () => ({ medications: [{ name: "ibuprofen", status: "current", unchecked: false, sourceTurnIds: ["t0"], evidence: "ibuprofen" }] }),
        });
        const store = createStore();
        const p = createPipeline({ store, fetch: api.fn, connect: server.connect, sleep: async () => {}, terminateTimeoutMs: 5 });
        await p.loadClinic();
        p.enterClinic();
        p.scanCard(ID_CARDS.find((c) => c.idNumber === "SYN-1001")!);
        await p.begin({ source: new FakeSource() });
        server.last.emit(turnMsg(0, true, "I take ibuprofen", "B"));
        await p.drain();
        const before = store.getState();
        for (const a of actions) {
          if (a === "enter") p.enterClinic();
          else if (a === "openScan") p.openScan();
          else if (a === "notThisPatient") p.notThisPatient();
          else if ("scan" in a) p.scanCard(ID_CARDS[a.scan]!);
          else p.chooseCheckIn(PATIENTS[a.choose]!.id);
        }
        const after = store.getState();
        expect(after.visit).toBe(before.visit);
        expect(after.turns).toBe(before.turns);
        expect(after.visit.warningsShown.length).toBeGreaterThan(0); // the check ran on the record plus the chart
        expect(api.calls.some((c) => c.url === "/api/note")).toBe(false);
      }),
      { numRuns: 40 },
    );
  });
});
