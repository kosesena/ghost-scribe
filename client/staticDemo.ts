// Static hosted demo (Req 15): the data of `data/` bundled into the client and a `fetch` that answers the app's
// /api routes from it. Only `App.tsx` loads this module, and only when the build has VITE_STATIC_DEMO=1.
// Nothing here creates a warning: the checks run in the pipeline from `shared/rules.ts`, as in a live visit.
import { z } from "zod";
import { DEMOS, DemoPatchesSchema, DemoTurnsSchema, type DemoPatches } from "../shared/demo";
import { IdCardSchema, PatientRecordSchema, type IdCard, type PatientRecord } from "../shared/schema";
import type { IncomingTurn } from "../shared/turns";

export interface StaticDemoData {
  records: PatientRecord[];
  idCards: IdCard[];
  turns: Record<string, IncomingTurn[]>;
  patches: Record<string, DemoPatches>;
  /** The note draft the language model wrote for each demo visit, recorded once (scripts/record-demo-notes.ts). */
  notes?: Record<string, unknown>;
  /** URL of each demo WAV (a hashed asset of the build). */
  audio: Record<string, string>;
}

export interface StaticApi {
  fetch: typeof fetch;
  /** The demo whose patches answer /api/extract. Set before Begin. */
  useDemo(id: string): void;
}

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

/** A fetch for the app's own routes. The data is a parameter so a test can pass the real files without the flag. */
export function createStaticFetch(data: Pick<StaticDemoData, "records" | "idCards" | "patches" | "notes">): StaticApi {
  let demo: string | undefined;
  const handle = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const raw = typeof input === "string" ? input : "href" in input ? input.href : input.url;
    const pathname = raw.replace(/^[a-z]+:\/\/[^/]+/i, "").split(/[?#]/)[0]!;
    const method = (init?.method ?? "GET").toUpperCase();
    if (pathname === "/api/patients" && method === "GET") return jsonResponse(data.records);
    if (pathname === "/api/idcards" && method === "GET") return jsonResponse(data.idCards);
    if (pathname === "/api/extract" && method === "POST") {
      let turnId: unknown;
      try {
        turnId = (JSON.parse(String(init?.body ?? "")) as { turnId?: unknown }).turnId;
      } catch {
        return jsonResponse({ error: "invalid request" }, 400);
      }
      if (typeof turnId !== "string") return jsonResponse({ error: "invalid request" }, 400);
      const stored = demo === undefined ? undefined : data.patches[demo];
      return jsonResponse(stored && Object.hasOwn(stored, turnId) ? stored[turnId] : {}); // no stored patch: nothing to add
    }
    if (pathname === "/api/note" && method === "POST") {
      // Kept for scripts/record-demo-notes.ts, which reads the note input of a finished recorded visit.
      (globalThis as { __demoNoteInput?: unknown }).__demoNoteInput = init?.body;
      const stored = demo === undefined ? undefined : data.notes?.[demo];
      return stored ? jsonResponse(stored) : jsonResponse({ error: "no recorded note" }, 404);
    }
    // Signing keeps the note in the browser: the store already holds it, so there is nothing to write (Req 15.7).
    if (pathname === "/api/notes" && method === "POST") return jsonResponse({ saved: true });
    return jsonResponse({ error: "not available in the recorded demo" }, 404);
  };
  return { fetch: handle as typeof fetch, useDemo: (id) => void (demo = id) };
}

/** Files keyed by the demo id in their name (`.../visit-2.turns.json` becomes `visit-2`). */
const byDemo = <T>(files: Record<string, T>): Record<string, T> =>
  Object.fromEntries(Object.entries(files).flatMap(([p, v]) => {
    const id = /\/(visit-\d+)\.[^/]+$/.exec(p)?.[1];
    return id ? [[id, v] as const] : [];
  }));

/** The bundled data of `data/`, validated by the schemas the server's answers go through (Req 15.2). */
export function staticDemoData(): StaticDemoData {
  const records = import.meta.glob("../data/patients/*.json", { eager: true, import: "default" });
  const cards = import.meta.glob("../data/idcards/*.json", { eager: true, import: "default" });
  const turns = import.meta.glob("../data/demos/*/*.turns.json", { eager: true, import: "default" });
  const patches = import.meta.glob("../data/demos/*/*.patches.json", { eager: true, import: "default" });
  const notes = import.meta.glob("../data/demos/*/*.note.json", { eager: true, import: "default" });
  const audio = import.meta.glob("../data/demos/*/*.wav", { eager: true, query: "?url", import: "default" });
  const sorted = <T>(files: Record<string, T>) => Object.keys(files).sort().map((k) => files[k]);
  const ids = DEMOS.map((d) => d.id);
  const [t, p, a] = [byDemo(turns), byDemo(patches), byDemo(audio)];
  return {
    records: z.array(PatientRecordSchema).parse(sorted(records)),
    idCards: z.array(IdCardSchema).parse(sorted(cards)),
    turns: Object.fromEntries(ids.map((id) => [id, DemoTurnsSchema.parse(t[id])])),
    patches: Object.fromEntries(ids.map((id) => [id, DemoPatchesSchema.parse(p[id])])),
    notes: byDemo(notes),
    audio: Object.fromEntries(ids.map((id) => [id, a[id] as string])),
  };
}
