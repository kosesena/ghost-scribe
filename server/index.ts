// Ghost Scribe server: Node `http` with a tiny router (design section 2). It mints tokens, proxies the LLM,
// reads records and ID cards, and writes signed notes (Req 9.1). Nothing else.
import { createServer, type Server } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { redact } from "../shared/redact";
import { loadAllIdCards, IdCardLoadError } from "./idcards";
import { createGateway, GatewayError, type Gateway } from "./llm";
import {
  buildExtractionMessages,
  buildNoteMessages,
  EXTRACTION_SCHEMA_NAME,
  ExtractRequestSchema,
  extractionJsonSchema,
  NOTE_SCHEMA_NAME,
  noteJsonSchema,
  NoteRequestSchema,
} from "./prompts";
import { loadAllRecords, RecordLoadError } from "./records";
import { createStore, realFileOps, SignedNoteBodySchema, StoreError, type FileOps } from "./store";
import { mintToken, TokenError } from "./token";

export const KEY_VARIABLE = "ASSEMBLYAI_API_KEY";
export const DEFAULT_HOST = "127.0.0.1";
export const DEFAULT_PORT = 8787;
export const DEFAULT_MODEL = "gpt-6-luna";
export const MAX_BODY_BYTES = 2_000_000;

// ---------------------------------------------------------------- start-up (Req 9.2, 9.5)

export class MissingKeyError extends Error {
  constructor() {
    super(`${KEY_VARIABLE} is missing. Add it to .env.local and start the server again.`);
    this.name = "MissingKeyError";
  }
}

/** Parse KEY=value lines of an env file. Comments, blank lines, `export ` and simple quotes are handled. */
export function parseEnv(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/.exec(line);
    if (!m || line.trimStart().startsWith("#")) continue;
    let value = m[2]!;
    const quote = value[0];
    if ((quote === '"' || quote === "'") && value.endsWith(quote) && value.length >= 2) value = value.slice(1, -1);
    out[m[1]!] = value;
  }
  return out;
}

/** The key, or a MissingKeyError that names the variable and never shows a value. */
export function requireApiKey(env: Record<string, string | undefined>): string {
  const key = env[KEY_VARIABLE]?.trim();
  if (!key) throw new MissingKeyError();
  return key;
}

// ---------------------------------------------------------------- local origin (Req 9.7)

const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]"]);

function hostnameOf(hostHeader: string): string {
  try {
    return new URL(`http://${hostHeader}`).hostname;
  } catch {
    return "";
  }
}

/** Host must be local (blocks DNS rebinding) and, when the browser sends an Origin, that must be local too. */
export function isLocalRequest(headers: Record<string, string | undefined>): boolean {
  const host = headers["host"];
  if (!host || !LOCAL_HOSTS.has(hostnameOf(host))) return false;
  const origin = headers["origin"];
  if (origin === undefined) return true;
  try {
    return LOCAL_HOSTS.has(new URL(origin).hostname);
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------- app

export interface AppDeps {
  apiKey: string;
  dataDir: string;
  model?: string;
  fetch?: typeof fetch;
  now?: () => number;
  gateway?: Gateway;
  fileOps?: FileOps;
  log?: (line: string) => void;
}

export interface AppRequest {
  method: string;
  url: string;
  headers: Record<string, string | undefined>;
  body?: string;
}

export interface AppResponse {
  status: number;
  headers: Record<string, string>;
  body: unknown;
}

const json = (status: number, body: unknown, headers: Record<string, string> = {}): AppResponse => ({
  status,
  headers: { "Cache-Control": "no-store", ...headers },
  body,
});
const fail = (status: number, message: string, extra: Record<string, unknown> = {}, headers?: Record<string, string>) =>
  json(status, { error: message, ...extra }, headers);

/** 400 with the list of fields that are wrong (Req 9.9). */
function invalid(error: z.ZodError): AppResponse {
  return fail(400, "invalid request", {
    fields: error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
  });
}

export function createApp(deps: AppDeps): (req: AppRequest) => Promise<AppResponse> {
  const now = deps.now ?? Date.now;
  const clean = (v: unknown) => redact(v, deps.apiKey);
  const log = (line: string) => (deps.log ?? ((l: string) => console.log(l)))(clean(line));
  const store = createStore(deps.dataDir, deps.fileOps ?? realFileOps);
  const gateway =
    deps.gateway ??
    createGateway({ apiKey: deps.apiKey, model: deps.model ?? DEFAULT_MODEL, ...(deps.fetch ? { fetch: deps.fetch } : {}), now });

  function parseBody<S extends z.ZodType>(schema: S, raw: string | undefined): { ok: true; data: z.infer<S> } | { ok: false; res: AppResponse } {
    let value: unknown;
    try {
      value = JSON.parse(raw ?? "");
    } catch {
      return { ok: false, res: fail(400, "invalid request", { fields: [{ path: "", message: "body must be JSON" }] }) };
    }
    const parsed = schema.safeParse(value);
    return parsed.success ? { ok: true, data: parsed.data } : { ok: false, res: invalid(parsed.error) };
  }

  function gatewayFailure(err: unknown, label: string): AppResponse {
    if (err instanceof GatewayError) {
      log(`${label} gateway ${err.kind}`);
      switch (err.kind) {
        case "timeout":
          return fail(504, err.message);
        case "rate-limited":
          return fail(429, err.message, {}, err.retryAfterSeconds !== undefined ? { "Retry-After": String(Math.ceil(err.retryAfterSeconds)) } : {});
        case "bad-response":
          return fail(422, err.message);
        default:
          return fail(502, err.message);
      }
    }
    throw err;
  }

  async function route(req: AppRequest, pathname: string): Promise<AppResponse> {
    const method = req.method.toUpperCase();
    const allow = (...methods: string[]) =>
      methods.includes(method) ? undefined : fail(405, "method not allowed", {}, { Allow: methods.join(", ") });

    if (pathname === "/api/token") {
      const bad = allow("GET");
      if (bad) return bad;
      try {
        const t = await mintToken({ apiKey: deps.apiKey, ...(deps.fetch ? { fetch: deps.fetch } : {}), now });
        log("token minted");
        return json(200, t);
      } catch (err) {
        if (err instanceof TokenError) {
          log("token failed");
          return fail(502, err.message);
        }
        throw err;
      }
    }

    if (pathname === "/api/patients" || pathname.startsWith("/api/patients/")) {
      const bad = allow("GET");
      if (bad) return bad;
      try {
        if (pathname === "/api/patients") return json(200, await loadAllRecords(path.join(deps.dataDir, "patients")));
        let id: string;
        try {
          id = decodeURIComponent(pathname.slice("/api/patients/".length));
        } catch {
          return fail(404, "no such patient");
        }
        return json(200, await store.readRecord(id));
      } catch (err) {
        if (err instanceof StoreError && err.kind === "not-found") return fail(404, err.message);
        // Names the file and field (Req 3.10).
        if (err instanceof RecordLoadError) return fail(500, err.message, { file: err.file, field: err.field ?? null });
        throw err;
      }
    }

    if (pathname === "/api/idcards") {
      const bad = allow("GET"); // no write route (Req 12.4)
      if (bad) return bad;
      try {
        return json(200, await loadAllIdCards(path.join(deps.dataDir, "idcards")));
      } catch (err) {
        if (err instanceof IdCardLoadError) return fail(500, err.message, { file: err.file, field: err.field ?? null });
        throw err;
      }
    }

    if (pathname === "/api/notes") {
      const bad = allow("POST");
      if (bad) return bad;
      const body = parseBody(SignedNoteBodySchema, req.body);
      if (!body.ok) return body.res;
      try {
        const saved = await store.saveSignedNote(body.data);
        log(`note saved patient=${body.data.patientId} visit=${body.data.visitId}`);
        return json(200, { saved: true, path: saved.path });
      } catch (err) {
        if (err instanceof StoreError) {
          log(`note not saved: ${err.kind}`);
          return fail(err.kind === "not-found" ? 404 : err.kind === "conflict" ? 409 : 500, err.message);
        }
        throw err;
      }
    }

    if (pathname === "/api/extract") {
      const bad = allow("POST");
      if (bad) return bad;
      const body = parseBody(ExtractRequestSchema, req.body);
      if (!body.ok) return body.res;
      if (!body.data.turns.some((t) => t.id === body.data.turnId)) {
        return fail(400, "invalid request", { fields: [{ path: "turnId", message: "must be the id of one of the turns" }] });
      }
      try {
        const patch = await gateway.chat({
          messages: buildExtractionMessages(body.data),
          schemaName: EXTRACTION_SCHEMA_NAME,
          schema: extractionJsonSchema,
        });
        log(`extract turn=${body.data.turnId} ok`);
        return json(200, patch);
      } catch (err) {
        return gatewayFailure(err, `extract turn=${body.data.turnId}`);
      }
    }

    if (pathname === "/api/note") {
      const bad = allow("POST");
      if (bad) return bad;
      const body = parseBody(NoteRequestSchema, req.body);
      if (!body.ok) return body.res;
      try {
        const draft = await gateway.chat({
          messages: buildNoteMessages(body.data),
          schemaName: NOTE_SCHEMA_NAME,
          schema: noteJsonSchema,
        });
        log("note draft ok");
        return json(200, draft);
      } catch (err) {
        return gatewayFailure(err, "note");
      }
    }

    return fail(404, "not found");
  }

  return async (req) => {
    try {
      if (!isLocalRequest(req.headers)) {
        log("refused a request from a non-local origin");
        return fail(403, "only local requests are accepted");
      }
      const pathname = new URL(req.url, "http://localhost").pathname;
      return await route(req, pathname);
    } catch (err) {
      log(`internal error: ${clean(err)}`);
      return fail(500, "internal error");
    }
  };
}

// ---------------------------------------------------------------- http wrapper

export function createHttpServer(deps: AppDeps): Server {
  const handle = createApp(deps);
  return createServer((req, res) => {
    const chunks: Buffer[] = [];
    let size = 0;
    let tooBig = false;
    req.on("data", (c: Buffer) => {
      size += c.length;
      if (size > MAX_BODY_BYTES) tooBig = true;
      else chunks.push(c);
    });
    req.on("end", () => {
      const send = (r: AppResponse) => {
        res.writeHead(r.status, { "Content-Type": "application/json; charset=utf-8", ...r.headers });
        res.end(JSON.stringify(r.body));
      };
      if (tooBig) return send(fail(413, "request body too large"));
      const headers: Record<string, string | undefined> = {};
      for (const [k, v] of Object.entries(req.headers)) headers[k] = Array.isArray(v) ? v.join(",") : v;
      handle({ method: req.method ?? "GET", url: req.url ?? "/", headers, body: Buffer.concat(chunks).toString("utf8") }).then(send, () =>
        send(fail(500, "internal error")),
      );
    });
    req.on("error", () => res.destroy());
  });
}

// ---------------------------------------------------------------- main

export function main(): void {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const envFile = path.join(root, ".env.local");
  const fromFile = existsSync(envFile) ? parseEnv(readFileSync(envFile, "utf8")) : {};
  let apiKey: string;
  try {
    apiKey = requireApiKey({ ...fromFile, ...process.env });
  } catch (err) {
    console.error(err instanceof MissingKeyError ? err.message : "Could not read the configuration.");
    process.exit(1);
  }
  const port = Number(process.env["PORT"] ?? DEFAULT_PORT);
  const host = process.env["HOST"] ?? DEFAULT_HOST;
  const model = process.env["LLM_MODEL"] ?? fromFile["LLM_MODEL"] ?? DEFAULT_MODEL;
  const server = createHttpServer({ apiKey, dataDir: path.join(root, "data"), model });
  server.listen(port, host, () => console.log(`Ghost Scribe server on http://${host}:${port}`));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
