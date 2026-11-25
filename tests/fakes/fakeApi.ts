// Fake server routes for pipeline tests: a stub `fetch` for /api/token, /api/patients, /api/idcards, /api/extract
// and /api/note, plus a fake audio source. No network, no real LLM.
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import type { AudioSource } from "../../client/audio";
import type { IdCard, PatientRecord } from "../../shared/schema";

const dataDir = path.resolve(import.meta.dirname, "../../data");
const readDir = <T>(dir: string): T[] =>
  readdirSync(path.join(dataDir, dir))
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((f) => JSON.parse(readFileSync(path.join(dataDir, dir, f), "utf8")) as T);

export const PATIENTS = readDir<PatientRecord>("patients");
export const ID_CARDS = readDir<IdCard>("idcards");
export const byName = (name: string) => PATIENTS.find((p) => p.fullName === name)!;
export const cardOf = (name: string) => ID_CARDS.find((c) => c.fullName === name && c.idNumber === byName(name).idNumber)!;

export interface Call {
  url: string;
  method: string;
  body: unknown;
}

export interface ApiOptions {
  /** Answer for POST /api/extract; return a Response to control the status. Default: an empty patch. */
  extract?: (body: any, call: number) => unknown | Response | Promise<unknown | Response>;
  /** Answer for POST /api/note. Default: 500. */
  note?: (body: any, call: number) => unknown | Response | Promise<unknown | Response>;
  patients?: () => Response;
  idcards?: () => Response;
  tokenFails?: boolean;
}

const jsonRes = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } });

export function fakeApi(opts: ApiOptions = {}) {
  const calls: Call[] = [];
  let tokens = 0;
  const counts: Record<string, number> = {};
  const fn = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    calls.push({ url, method, body });
    counts[url] = (counts[url] ?? 0) + 1;
    const wrap = async (f: ((b: any, n: number) => unknown) | undefined, dflt: Response) => {
      if (!f) return dflt;
      const out = await f(body, counts[url]!);
      return out instanceof Response ? out : jsonRes(out);
    };
    switch (url) {
      case "/api/token":
        return opts.tokenFails ? jsonRes({ error: "no" }, 502) : jsonRes({ token: `tok${++tokens}`, expiresAt: 0 });
      case "/api/patients":
        return opts.patients ? opts.patients() : jsonRes(PATIENTS);
      case "/api/idcards":
        return opts.idcards ? opts.idcards() : jsonRes(ID_CARDS);
      case "/api/extract":
        return wrap(opts.extract, jsonRes({}));
      case "/api/note":
        return wrap(opts.note, jsonRes({ error: "down" }, 500));
      default:
        return jsonRes({ error: "not found" }, 404);
    }
  }) as typeof fetch;
  return { fn, calls, count: (url: string) => calls.filter((c) => c.url === url).length };
}

export { jsonRes };

export class FakeSource implements AudioSource {
  started = false;
  stopped = false;
  onFrame: ((f: Uint8Array) => void) | undefined;
  constructor(private readonly failWith?: Error) {}
  async start(onFrame: (f: Uint8Array) => void): Promise<void> {
    if (this.failWith) throw this.failWith;
    this.started = true;
    this.onFrame = onFrame;
  }
  async stop(): Promise<void> {
    this.stopped = true;
  }
}
