// Fake WebSocket server and token endpoint for stream tests. No network.
import type { SocketLike } from "../../client/stream";

export class FakeSocket implements SocketLike {
  sent: (string | Uint8Array)[] = [];
  closed = false;
  onopen: SocketLike["onopen"] = null;
  onmessage: SocketLike["onmessage"] = null;
  onclose: SocketLike["onclose"] = null;
  onerror: SocketLike["onerror"] = null;
  constructor(readonly url: string) {}
  send(data: string | Uint8Array): void {
    this.sent.push(data);
  }
  close(): void {
    this.closed = true;
  }
  get json(): Record<string, unknown>[] {
    return this.sent.filter((s): s is string => typeof s === "string").map((s) => JSON.parse(s));
  }
  get frames(): Uint8Array[] {
    return this.sent.filter((s): s is Uint8Array => typeof s !== "string");
  }
  /** Server to client. */
  emit(msg: unknown): void {
    this.onmessage?.({ data: JSON.stringify(msg) });
  }
  /** Server drops the connection. */
  drop(): void {
    this.onclose?.({});
  }
}

export class FakeServer {
  sockets: FakeSocket[] = [];
  model = "assemblyai-stt-3-7-realtime";
  /** Sockets that should close at once instead of sending Begin (connection refused). */
  refuse = 0;
  autoTermination = true;
  connect = (url: string): FakeSocket => {
    const s = new FakeSocket(url);
    this.sockets.push(s);
    queueMicrotask(() => {
      if (this.refuse > 0) {
        this.refuse -= 1;
        s.drop();
        return;
      }
      s.emit({ type: "Begin", id: `s${this.sockets.length}`, configuration: { model: this.model } });
    });
    const send = s.send.bind(s);
    s.send = (d) => {
      send(d);
      if (this.autoTermination && typeof d === "string" && JSON.parse(d).type === "Terminate") {
        queueMicrotask(() => s.emit({ type: "Termination" }));
      }
    };
    return s;
  };
  get last(): FakeSocket {
    return this.sockets[this.sockets.length - 1]!;
  }
}

/** Token endpoint: a fresh token per call. */
export function fakeTokenFetch(opts: { fail?: boolean } = {}) {
  const calls: string[] = [];
  const fn = (async (input: RequestInfo | URL) => {
    calls.push(String(input));
    if (opts.fail) return new Response("no", { status: 500 });
    return new Response(JSON.stringify({ token: `tok${calls.length}`, expiresAt: 0 }), { status: 200 });
  }) as typeof fetch;
  return { fn, calls };
}

export const turnMsg = (order: number, end: boolean, text = "hi", label = "A") => ({
  type: "Turn",
  turn_order: order,
  end_of_turn: end,
  transcript: text,
  speaker_label: label,
  words: [{ start: order * 1000, text }],
});

export const tick = () => new Promise<void>((r) => setTimeout(r, 0));
