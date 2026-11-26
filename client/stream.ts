// AssemblyAI streaming client (design section 6; Req 2.1 to 2.6, 2.9 to 2.11, 9.4). Framework-free.
// The browser holds only the short-lived token from GET /api/token, never the API key.
// The WebSocket and the token fetch are injected, so tests use fakes and make no network calls.
import type { AudioSource } from "./audio";
import type { IncomingTurn } from "../shared/turns";

export const STREAM_URL = "wss://streaming.assemblyai.com/v3/ws";
export const STREAM_MODEL = "assemblyai-stt-3-7-realtime";
/** Turn ids are `t${turn_order + epoch * EPOCH_STRIDE}`; each connection numbers its turns from 0 (Req 2.10). */
export const EPOCH_STRIDE = 1_000_000;
export const RECONNECT_DELAYS_MS = [1000, 2000, 4000];
export const TERMINATE_TIMEOUT_MS = 5000;

/** The part of a WebSocket that the client uses. The browser WebSocket fits it. */
export interface SocketLike {
  send(data: string | Uint8Array): void;
  close(): void;
  onopen: ((ev: unknown) => void) | null;
  onmessage: ((ev: { data: unknown }) => void) | null;
  onclose: ((ev: unknown) => void) | null;
  onerror: ((ev: unknown) => void) | null;
}

export type StreamStatus = "connecting" | "listening" | "reconnecting" | "ended" | "error";

export type StreamEvent =
  | { type: "partial"; turn: IncomingTurn }
  | { type: "final"; turn: IncomingTurn };

export interface StreamOptions {
  keyTerms: string[];
  onEvent: (e: StreamEvent) => void;
  onStatus?: (status: StreamStatus, detail?: string) => void;
  connect?: (url: string) => SocketLike;
  fetch?: typeof fetch;
  tokenUrl?: string;
  sleep?: (ms: number) => Promise<void>;
  reconnectDelaysMs?: number[];
  terminateTimeoutMs?: number;
  /** Audio sent so far, in ms. Each connection times its words from 0, so this is added to put them on one clock (Req 13.2). */
  clockMs?: () => number;
}

export class StreamError extends Error {}

const realSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Connection URL (Req 2.2). `keyterms_prompt` is a JSON string here; in UpdateConfiguration it is an array. */
export function buildStreamUrl(token: string, keyTerms: readonly string[]): string {
  const p = new URLSearchParams({
    speech_model: STREAM_MODEL,
    domain: "medical-v1",
    speaker_labels: "true",
    max_speakers: "2",
    sample_rate: "16000",
    encoding: "pcm_s16le",
    min_turn_silence: "800",
    max_turn_silence: "3600",
  });
  if (keyTerms.length > 0) p.set("keyterms_prompt", JSON.stringify(keyTerms));
  p.set("token", token);
  return `${STREAM_URL}?${p.toString()}`;
}

interface TurnMessage {
  turn_order?: unknown;
  end_of_turn?: unknown;
  transcript?: unknown;
  speaker_label?: unknown;
  words?: unknown;
}

/** Turn message to an IncomingTurn with the epoch offset applied; undefined if it is malformed. */
export function parseTurn(msg: TurnMessage, epoch: number, clockBaseMs = 0): IncomingTurn | undefined {
  if (typeof msg.turn_order !== "number" || !Number.isInteger(msg.turn_order) || msg.turn_order < 0) return undefined;
  if (typeof msg.transcript !== "string") return undefined;
  const order = msg.turn_order + epoch * EPOCH_STRIDE;
  const words = Array.isArray(msg.words) ? (msg.words as { start?: unknown; end?: unknown }[]) : [];
  const first = words[0];
  const lastEnd = words[words.length - 1]?.end;
  return {
    id: `t${order}`,
    order,
    rawSpeakerLabel: typeof msg.speaker_label === "string" && msg.speaker_label !== "" ? msg.speaker_label : "UNKNOWN",
    text: msg.transcript,
    startMs: typeof first?.start === "number" ? first.start : 0,
    ...(typeof lastEnd === "number" ? { endMs: lastEnd + clockBaseMs } : {}),
  };
}

export class StreamClient {
  private terms: string[];
  private socket: SocketLike | undefined;
  private open = false; // Begin received on the current socket
  private epoch = -1;
  private closing = false; // we ended it ourselves; do not reconnect
  private dead = false;
  private onTermination: (() => void) | undefined;
  private readonly connectFn: (url: string) => SocketLike;
  private readonly fetchFn: typeof fetch;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly delays: number[];

  constructor(private readonly opts: StreamOptions) {
    this.terms = [...opts.keyTerms];
    this.connectFn = opts.connect ?? ((url) => new WebSocket(url) as unknown as SocketLike);
    this.fetchFn = opts.fetch ?? ((...a) => fetch(...a));
    this.sleep = opts.sleep ?? realSleep;
    this.delays = opts.reconnectDelaysMs ?? RECONNECT_DELAYS_MS;
  }

  get keyTerms(): readonly string[] {
    return this.terms;
  }

  /** Fetch a token, open the socket, and resolve once `Begin` has been checked. Rejects on any failure. */
  async start(): Promise<void> {
    this.opts.onStatus?.("connecting");
    try {
      await this.connectOnce();
    } catch (err) {
      this.dead = true;
      this.opts.onStatus?.("error", (err as Error).message);
      throw err;
    }
    this.opts.onStatus?.("listening");
  }

  /** Send one PCM frame. Frames are dropped while there is no open connection or while ending. */
  sendAudio(frame: Uint8Array): void {
    if (this.socket && this.open && !this.closing) this.socket.send(frame);
  }

  /** Replace the key terms. Sent on the open socket without reconnecting; kept for a later reconnect (Req 3.8). */
  updateKeyTerms(terms: string[]): void {
    this.terms = [...terms];
    if (this.socket && this.open && !this.closing) {
      this.socket.send(JSON.stringify({ type: "UpdateConfiguration", keyterms_prompt: this.terms }));
    }
  }

  /** Send Terminate and wait for Termination (at most the timeout), then close (design step 8). */
  async terminate(): Promise<void> {
    if (this.closing) return;
    this.closing = true;
    const socket = this.socket;
    if (socket && this.open) {
      const done = new Promise<void>((resolve) => {
        this.onTermination = resolve;
      });
      socket.send(JSON.stringify({ type: "Terminate" }));
      let timer: ReturnType<typeof setTimeout> | undefined;
      const timeout = new Promise<void>((r) => {
        timer = setTimeout(r, this.opts.terminateTimeoutMs ?? TERMINATE_TIMEOUT_MS);
      });
      await Promise.race([done, timeout]);
      clearTimeout(timer);
    }
    this.onTermination = undefined;
    this.open = false;
    this.socket = undefined;
    socket?.close();
    this.opts.onStatus?.("ended");
  }

  private async fetchToken(): Promise<string> {
    let res: Response;
    try {
      res = await this.fetchFn(this.opts.tokenUrl ?? "/api/token");
    } catch {
      throw new StreamError("Could not reach the server to get a streaming token.");
    }
    if (!res.ok) throw new StreamError(`The server could not give a streaming token (status ${res.status}).`);
    const body = (await res.json().catch(() => undefined)) as { token?: unknown } | undefined;
    if (typeof body?.token !== "string" || body.token === "") throw new StreamError("The server sent no streaming token.");
    return body.token;
  }

  /** Token, socket, Begin check. Each call is a new connection with its own epoch (Req 9.4, 2.10). */
  private async connectOnce(): Promise<void> {
    const token = await this.fetchToken();
    this.epoch += 1;
    const epoch = this.epoch;
    const socket = this.connectFn(buildStreamUrl(token, this.terms));
    let baseMs = 0;
    this.socket = socket;
    this.open = false;
    await new Promise<void>((resolve, reject) => {
      let begun = false;
      const fail = (msg: string) => {
        if (begun) return;
        begun = true;
        reject(new StreamError(msg));
      };
      socket.onerror = () => fail("The streaming connection failed.");
      socket.onmessage = (ev) => {
        if (socket !== this.socket) return;
        const msg = parseJson(ev.data);
        if (!msg) return;
        if (!begun) {
          if (msg.type !== "Begin") return;
          const model = (msg.configuration as { model?: unknown } | undefined)?.model;
          if (model !== STREAM_MODEL) {
            fail(`The streaming service used model "${String(model)}", not "${STREAM_MODEL}".`);
            socket.close();
            return;
          }
          begun = true;
          this.open = true;
          baseMs = this.opts.clockMs?.() ?? 0; // this connection's word times start here
          resolve();
          return;
        }
        this.handle(msg, epoch, baseMs);
      };
      socket.onclose = () => {
        if (socket !== this.socket) return;
        this.open = false;
        if (!begun) return fail("The streaming connection closed before it began.");
        void this.onDrop();
      };
    });
  }

  private handle(msg: Record<string, unknown>, epoch: number, baseMs: number): void {
    if (msg.type === "Turn") {
      const turn = parseTurn(msg as TurnMessage, epoch, baseMs);
      if (turn) this.opts.onEvent({ type: msg.end_of_turn === true ? "final" : "partial", turn });
    } else if (msg.type === "Termination") {
      this.onTermination?.();
    }
  }

  /** Unexpected close: up to 3 attempts, each with a fresh token and a growing delay (Req 2.10, 2.11). */
  private async onDrop(): Promise<void> {
    if (this.closing || this.dead) return;
    this.opts.onStatus?.("reconnecting");
    for (const delay of this.delays) {
      await this.sleep(delay);
      if (this.closing) return;
      try {
        await this.connectOnce();
        this.opts.onStatus?.("listening");
        return;
      } catch (err) {
        if (err instanceof StreamError && err.message.includes("not \"" + STREAM_MODEL)) break; // wrong model: do not retry
      }
    }
    this.dead = true;
    this.open = false;
    this.opts.onStatus?.("error", "The connection was lost and could not be restored. You can end the visit.");
  }
}

function parseJson(data: unknown): Record<string, unknown> | undefined {
  if (typeof data !== "string") return undefined;
  try {
    const v: unknown = JSON.parse(data);
    return v && typeof v === "object" ? (v as Record<string, unknown>) : undefined;
  } catch {
    return undefined;
  }
}

/** End-visit sequence (Req 1.4): Terminate, wait for Termination, stop audio, drain the extraction queue. */
export async function endVisit(parts: {
  stream: Pick<StreamClient, "terminate">;
  source: Pick<AudioSource, "stop">;
  drain: () => Promise<void>;
}): Promise<void> {
  await parts.stream.terminate();
  await parts.source.stop();
  await parts.drain();
}
