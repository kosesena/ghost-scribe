import { cp, mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { createApp, isLocalRequest, MissingKeyError, parseEnv, requireApiKey, type AppRequest } from "../server/index";
import { GatewayError, type Gateway } from "../server/llm";
import { buildExtractionMessages, buildNoteMessages, EXTRACTION_SYSTEM_PROMPT, NOTE_SYSTEM_PROMPT } from "../server/prompts";
import { writeJsonAtomic } from "../server/store";
import { mintToken } from "../server/token";

const KEY = "test-key-0123456789abcdef";
const dataSrc = path.resolve(__dirname, "../data");
const local = { host: "127.0.0.1:8787" };

async function setup(extra: Record<string, unknown> = {}) {
  const dataDir = await mkdtemp(path.join(tmpdir(), "gs-"));
  await cp(dataSrc, dataDir, { recursive: true });
  const logs: string[] = [];
  const chat = vi.fn(async (_req: unknown) => ({ medications: [] }) as unknown);
  const gateway: Gateway = { chat };
  const app = createApp({ apiKey: KEY, dataDir, log: (l) => logs.push(l), gateway, ...extra });
  const call = (method: string, url: string, body?: unknown, headers: Record<string, string> = local) =>
    app({ method, url, headers, ...(body !== undefined ? { body: typeof body === "string" ? body : JSON.stringify(body) } : {}) } as AppRequest);
  return { dataDir, logs, chat, call };
}

const turn = (id: string, text: string, speaker: "doctor" | "patient" = "patient") => ({ id, order: Number(id.replace(/\D/g, "")), speaker, text });
const emptyChart = { symptoms: [], vitals: [], medications: [], removed: [] };
const signedNote = {
  subjective: [{ text: "Headache", sources: [{ turnId: "t1" }], evidence: "headache" }],
  objective: [],
  assessment: [],
  plan: [],
  warnings: [],
  signedAt: "2026-11-24T10:00:00.000Z",
  addenda: [],
};
const storedTurn = { id: "t1", order: 1, speaker: "patient", rawSpeakerLabel: "A", text: "I have a headache", startMs: 0, extraction: "done" };

describe("start-up and origin", () => {
  it("Proves 9.5: a missing key refuses to start and names the variable, not a value", () => {
    expect(() => requireApiKey({})).toThrow(MissingKeyError);
    expect(() => requireApiKey({ ASSEMBLYAI_API_KEY: "  " })).toThrow(/ASSEMBLYAI_API_KEY/);
    expect(requireApiKey({ ASSEMBLYAI_API_KEY: "abc" })).toBe("abc");
  });

  it("parses env file lines", () => {
    expect(parseEnv('# c\nA=1\nexport B="two"\n\nC = x y ')).toEqual({ A: "1", B: "two", C: "x y" });
  });

  it("Proves 9.7: only local hosts and origins are accepted", async () => {
    expect(isLocalRequest({ host: "localhost:5173", origin: "http://localhost:5173" })).toBe(true);
    expect(isLocalRequest({ host: "127.0.0.1:8787" })).toBe(true);
    expect(isLocalRequest({ host: "127.0.0.1:8787", origin: "https://evil.example" })).toBe(false);
    expect(isLocalRequest({ host: "evil.example" })).toBe(false);
    expect(isLocalRequest({})).toBe(false);
    const { call } = await setup();
    expect((await call("GET", "/api/patients", undefined, { host: "evil.example" })).status).toBe(403);
    expect((await call("GET", "/api/patients", undefined, { ...local, origin: "http://attacker.test" })).status).toBe(403);
  });

  it("answers 404 for unknown routes and 405 for wrong methods", async () => {
    const { call } = await setup();
    expect((await call("GET", "/nope")).status).toBe(404);
    expect((await call("POST", "/api/token")).status).toBe(405);
  });
});

describe("token route", () => {
  it("Proves 9.3, 9.4: mints a fresh token per call and returns only token and expiry", async () => {
    let n = 0;
    const f = vi.fn(async (_u: unknown, _i?: RequestInit) => new Response(JSON.stringify({ token: `tok-${++n}`, expires_in_seconds: 600, extra: KEY })));
    const { call } = await setup({ fetch: f, now: () => 0 });
    const a = await call("GET", "/api/token");
    const b = await call("GET", "/api/token");
    expect(a.body).toEqual({ token: "tok-1", expiresAt: new Date(600_000).toISOString() });
    expect((b.body as { token: string }).token).toBe("tok-2");
    expect(f).toHaveBeenCalledTimes(2);
    const [url, init] = f.mock.calls[0]!;
    expect(url).toBe("https://token.assemblyai.com/v1/token");
    expect(JSON.parse(String(init!.body))).toMatchObject({ product: "streaming", expires_in_seconds: 600 });
  });

  it("Proves 9.6: a failing token call gives a clear error without the key", async () => {
    const f = vi.fn(async () => new Response(`bad ${KEY}`, { status: 401 }));
    const { call, logs } = await setup({ fetch: f });
    const res = await call("GET", "/api/token");
    expect(res.status).toBe(502);
    expect(JSON.stringify(res.body)).not.toContain(KEY);
    expect((res.body as { error: string }).error).toMatch(/API key/);
    const net = await mintToken({ apiKey: KEY, fetch: (async () => Promise.reject(new Error(KEY))) as unknown as typeof fetch }).catch((e: Error) => e);
    expect((net as Error).message).not.toContain(KEY);
    expect(logs.join("\n")).not.toContain(KEY);
  });

  it("Proves 9.6: a token answer without a token is an error", async () => {
    const { call } = await setup({ fetch: async () => new Response("{}") });
    expect((await call("GET", "/api/token")).status).toBe(502);
  });
});

describe("patients and ID cards", () => {
  it("Proves 3.1, 9.1: lists the records and reads one by id", async () => {
    const { call } = await setup();
    const all = await call("GET", "/api/patients");
    expect(all.status).toBe(200);
    expect(all.body).toHaveLength(4);
    const one = await call("GET", "/api/patients/p1-maria-lindqvist");
    expect(one.body).toMatchObject({ id: "p1-maria-lindqvist", synthetic: true });
    expect((await call("GET", "/api/patients/nobody")).status).toBe(404);
    expect((await call("GET", "/api/patients/..%2F..%2Fpackage")).status).toBe(404);
  });

  it("Proves 3.10: a broken record names the file and field", async () => {
    const { call, dataDir } = await setup();
    await writeFile(path.join(dataDir, "patients", "p1-maria-lindqvist.json"), JSON.stringify({ synthetic: true, id: "p1", age: "old" }));
    const res = await call("GET", "/api/patients");
    expect(res.status).toBe(500);
    expect((res.body as { file: string }).file).toBe("p1-maria-lindqvist.json");
  });

  it("Proves 12.4, 9.1: serves the synthetic cards read-only", async () => {
    const { call } = await setup();
    const res = await call("GET", "/api/idcards");
    expect(res.status).toBe(200);
    expect((res.body as unknown[]).length).toBeGreaterThan(0);
    for (const m of ["POST", "PUT", "DELETE", "PATCH"]) expect((await call(m, "/api/idcards", {})).status).toBe(405);
  });

  it("Proves 12.9: a broken card file is named with its field", async () => {
    const { call, dataDir } = await setup();
    await writeFile(path.join(dataDir, "idcards", "zz-broken.json"), JSON.stringify({ synthetic: true, label: "x", idNumber: "REAL-1", fullName: "A B", birthDate: "1980-01-01" }));
    const res = await call("GET", "/api/idcards");
    expect(res.status).toBe(500);
    expect(res.body).toMatchObject({ file: "zz-broken.json", field: "idNumber" });
    expect((res.body as { error: string }).error).toContain("zz-broken.json");
  });
});

describe("signed notes", () => {
  const body = { patientId: "p1-maria-lindqvist", visitId: "v1", note: signedNote, turns: [storedTurn] };

  it("Proves 7.14, 7.16, 9.8, 9.11: stores note and transcript, adds a past note, leaves no temp files", async () => {
    const { call, dataDir } = await setup();
    const res = await call("POST", "/api/notes", body);
    expect(res.status).toBe(200);
    const stored = JSON.parse(await readFile(path.join(dataDir, "notes", "p1-maria-lindqvist", "v1.json"), "utf8"));
    expect(stored.transcript).toEqual([storedTurn]);
    expect(stored.note.signedAt).toBe(signedNote.signedAt);
    expect(JSON.stringify(stored)).not.toMatch(/audio/i);
    const rec = JSON.parse(await readFile(path.join(dataDir, "patients", "p1-maria-lindqvist.json"), "utf8"));
    expect(rec.pastNotes).toHaveLength(3);
    expect((await readdir(path.join(dataDir, "patients"))).filter((f) => f.endsWith(".tmp"))).toEqual([]);
    expect((await call("POST", "/api/notes", body)).status).toBe(200);
    expect(JSON.parse(await readFile(path.join(dataDir, "patients", "p1-maria-lindqvist.json"), "utf8")).pastNotes).toHaveLength(3);
  });

  it("Proves 7.15: a second signature with a different time does not replace the original", async () => {
    const { call } = await setup();
    await call("POST", "/api/notes", body);
    const res = await call("POST", "/api/notes", { ...body, note: { ...signedNote, signedAt: "2026-11-25T10:00:00.000Z" } });
    expect(res.status).toBe(409);
  });

  it("Proves 7.18: a simulated write failure is reported, nothing is left half-written", async () => {
    let calls = 0;
    const fileOps = {
      writeFile: async (f: string, d: string) => {
        if (++calls === 2) throw new Error(`disk full ${KEY}`);
        await writeFile(f, d);
      },
      rename: (await import("node:fs/promises")).rename,
      rm: async (f: string) => (await import("node:fs/promises")).rm(f, { force: true }),
    };
    const { call, dataDir, logs } = await setup({ fileOps });
    const before = await readFile(path.join(dataDir, "patients", "p1-maria-lindqvist.json"), "utf8");
    const res = await call("POST", "/api/notes", body);
    expect(res.status).toBe(500);
    expect(JSON.stringify(res.body) + logs.join("")).not.toContain(KEY);
    expect(await readFile(path.join(dataDir, "patients", "p1-maria-lindqvist.json"), "utf8")).toBe(before);
    expect(await readdir(path.join(dataDir, "notes", "p1-maria-lindqvist"))).toEqual([]);
  });

  it("Proves 7.18: writeJsonAtomic leaves the old file and no temp file when the rename fails", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "gs-"));
    const file = path.join(dir, "a.json");
    await writeJsonAtomic(file, { v: 1 });
    const ops = { writeFile: (f: string, d: string) => writeFile(f, d), rename: async () => Promise.reject(new Error("no")), rm: async (f: string) => (await import("node:fs/promises")).rm(f, { force: true }) };
    await expect(writeJsonAtomic(file, { v: 2 }, ops)).rejects.toThrow();
    expect(JSON.parse(await readFile(file, "utf8"))).toEqual({ v: 1 });
    expect(await readdir(dir)).toEqual(["a.json"]);
  });

  it("Proves 9.9: bad bodies get 400 with a field list; unsafe ids and unknown patients are refused", async () => {
    const { call } = await setup();
    const bad = await call("POST", "/api/notes", { ...body, patientId: "../x", note: { ...signedNote, signedAt: undefined } });
    expect(bad.status).toBe(400);
    expect((bad.body as { fields: { path: string }[] }).fields.map((f) => f.path)).toEqual(expect.arrayContaining(["patientId", "note.signedAt"]));
    expect((await call("POST", "/api/notes", "{not json")).status).toBe(400);
    expect((await call("POST", "/api/notes", { ...body, patientId: "nobody" })).status).toBe(404);
  });
});

describe("LLM routes", () => {
  const extractBody = { turnId: "t2", turns: [turn("t1", "hello", "doctor"), turn("t2", "I take ibuprofen")], chart: emptyChart };

  it("Proves 4.2, 4.3: /api/extract sends the prompt, schema and window to the gateway and returns raw JSON", async () => {
    const { call, chat } = await setup();
    chat.mockResolvedValueOnce({ medications: [{ name: "ibuprofen" }] });
    const res = await call("POST", "/api/extract", extractBody);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ medications: [{ name: "ibuprofen" }] });
    const arg = chat.mock.calls[0]![0] as { messages: { content: string }[]; schemaName: string };
    expect(arg.schemaName).toBe("chart_patch");
    expect(arg.messages[1]!.content).toContain("I take ibuprofen");
  });

  it("Proves 9.9: extract rejects an invalid body, and a turnId that is not in the window", async () => {
    const { call, chat } = await setup();
    expect((await call("POST", "/api/extract", { turnId: "t1" })).status).toBe(400);
    expect((await call("POST", "/api/extract", { ...extractBody, turnId: "t9" })).status).toBe(400);
    expect(chat).not.toHaveBeenCalled();
  });

  it("Proves 4.13, 4.14: gateway failures map to 429 (Retry-After), 504, 502 and 422", async () => {
    const { call, chat } = await setup();
    chat.mockRejectedValueOnce(new GatewayError("rate-limited", "slow down", 4));
    const r429 = await call("POST", "/api/extract", extractBody);
    expect(r429.status).toBe(429);
    expect(r429.headers["Retry-After"]).toBe("4");
    chat.mockRejectedValueOnce(new GatewayError("timeout", "t"));
    expect((await call("POST", "/api/extract", extractBody)).status).toBe(504);
    chat.mockRejectedValueOnce(new GatewayError("unavailable", "u"));
    expect((await call("POST", "/api/extract", extractBody)).status).toBe(502);
    chat.mockRejectedValueOnce(new GatewayError("bad-response", "b"));
    expect((await call("POST", "/api/extract", extractBody)).status).toBe(422);
  });

  it("Proves 7.4: /api/note returns the raw draft; invalid bodies get 400", async () => {
    const { call, chat } = await setup();
    const draft = { subjective: [], objective: [], assessment: [], plan: [] };
    chat.mockResolvedValueOnce(draft);
    const input = { turns: [turn("t1", "hi")], chart: emptyChart, record: null, warnings: [] };
    const res = await call("POST", "/api/note", input);
    expect(res.body).toEqual(draft);
    expect((chat.mock.calls[0]![0] as { schemaName: string }).schemaName).toBe("soap_note_draft");
    expect((await call("POST", "/api/note", { turns: [] })).status).toBe(400);
  });

  it("Proves 9.2: an unexpected error answers 500 with no detail, and logs without the key", async () => {
    const { call, chat, logs } = await setup();
    chat.mockRejectedValueOnce(new Error(`secret ${KEY}`));
    const res = await call("POST", "/api/extract", extractBody);
    expect(res.status).toBe(500);
    expect(JSON.stringify(res.body)).not.toContain(KEY);
    expect(logs.join("\n")).not.toContain(KEY);
  });

  it("Proves 4.15, 7.7, 7.8: the prompts forbid inference and bound Assessment and Plan", () => {
    expect(EXTRACTION_SYSTEM_PROMPT).toMatch(/Never infer or suggest a diagnosis/);
    expect(EXTRACTION_SYSTEM_PROMPT).toMatch(/verbatim/);
    expect(EXTRACTION_SYSTEM_PROMPT).toMatch(/patient says they will take, are thinking of taking, want to take or have just started[^.]*`planned`/);
    expect(NOTE_SYSTEM_PROMPT).toMatch(/Do not add or suggest a diagnosis/);
    expect(NOTE_SYSTEM_PROMPT).toMatch(/planned/);
  });

  it("Proves 4.2: prompt snapshot", () => {
    expect(buildExtractionMessages({ ...extractBody, record: { conditions: ["Hypertension"], medications: [{ name: "warfarin", dose: "5 mg" }], allergies: [] } })).toMatchSnapshot();
    expect(buildNoteMessages({ turns: [turn("t1", "hi")], chart: emptyChart, record: null, warnings: [] })).toMatchSnapshot();
  });
});
