// LLM Gateway client: chat completions with a JSON schema (temperature 0 where the model accepts it), 30 s timeout, a queue that keeps
// to 30 requests per minute, and Retry-After handling on 429 (Req 4.3, 4.13, 9.10).
import { redact } from "../shared/redact";

export const GATEWAY_URL = "https://llm-gateway.assemblyai.com/v1/chat/completions";

export interface ChatMessage {
  role: "system" | "user";
  content: string;
}

export interface ChatRequest {
  messages: ChatMessage[];
  schemaName: string;
  schema: object;
}

export class GatewayError extends Error {
  constructor(
    public readonly kind: "timeout" | "rate-limited" | "unavailable" | "bad-response",
    message: string,
    public readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = "GatewayError";
  }
}

/** What a model accepts. Found by a live check on 25 Nov: gpt-6-luna and the Claude models reject temperature;
 * qwen models reject response_format. Unknown models get both, as before. */
export interface ModelCaps {
  temperature: boolean;
  responseFormat: boolean;
}

export function modelCaps(model: string): ModelCaps {
  const m = model.toLowerCase();
  return {
    temperature: !(m.startsWith("gpt-6-luna") || m.includes("claude")),
    responseFormat: !m.startsWith("qwen"),
  };
}

/** Parses a model reply as JSON, ignoring a surrounding ``` or ```json code fence. */
export function parseJsonReply(content: string): unknown {
  const t = content.trim();
  const fenced = /^```[a-zA-Z0-9]*\s*\n?([\s\S]*?)\n?\s*```$/.exec(t);
  return JSON.parse(fenced ? fenced[1]! : t);
}

export interface GatewayOptions {
  apiKey: string;
  model: string;
  fetch?: typeof fetch;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  timeoutMs?: number;
  perMinute?: number;
  maxTries?: number;
  defaultBackoffMs?: number;
  maxWaitMs?: number;
  /** Overrides what modelCaps says about the model. */
  caps?: Partial<ModelCaps>;
}

export interface Gateway {
  /** Returns the model's JSON answer, parsed but not validated against any schema. */
  chat(req: ChatRequest): Promise<unknown>;
}

/** Retry-After as seconds: a number, or an HTTP date. */
export function parseRetryAfter(value: string | null, nowMs: number): number | undefined {
  if (value === null) return undefined;
  const trimmed = value.trim();
  if (/^\d+(\.\d+)?$/.test(trimmed)) return Number(trimmed);
  const at = Date.parse(trimmed);
  return Number.isNaN(at) ? undefined : Math.max(0, (at - nowMs) / 1000);
}

export function createGateway(opts: GatewayOptions): Gateway {
  const doFetch = opts.fetch ?? fetch;
  const now = opts.now ?? Date.now;
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const timeoutMs = opts.timeoutMs ?? 30_000;
  const perMinute = opts.perMinute ?? 30;
  const maxTries = opts.maxTries ?? 3;
  const defaultBackoffMs = opts.defaultBackoffMs ?? 2_000;
  const maxWaitMs = opts.maxWaitMs ?? 30_000;
  const caps = { ...modelCaps(opts.model), ...opts.caps };
  const fail = (kind: GatewayError["kind"], text: string, retry?: number) =>
    new GatewayError(kind, redact(text, opts.apiKey), retry);

  // Start times of the calls made in the last minute. Calls wait here for a free slot, one at a time, in order.
  const starts: number[] = [];
  let tail: Promise<void> = Promise.resolve();

  async function takeSlot(): Promise<void> {
    for (;;) {
      const t = now();
      while (starts.length > 0 && t - starts[0]! >= 60_000) starts.shift();
      if (starts.length < perMinute) {
        starts.push(t);
        return;
      }
      await sleep(Math.max(1, 60_000 - (t - starts[0]!)));
    }
  }

  async function once(req: ChatRequest): Promise<unknown> {
    await (tail = tail.then(takeSlot, takeSlot));
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      return await call(req, ctl);
    } finally {
      clearTimeout(timer);
    }
  }

  function buildBody(req: ChatRequest): Record<string, unknown> {
    const body: Record<string, unknown> = { model: opts.model };
    if (caps.temperature) body["temperature"] = 0;
    if (caps.responseFormat) {
      body["messages"] = req.messages;
      body["response_format"] = { type: "json_schema", json_schema: { name: req.schemaName, schema: req.schema } };
    } else {
      const note = `Reply with only a JSON object that matches this JSON schema, with no other text:\n${JSON.stringify(req.schema)}`;
      const first = req.messages[0];
      body["messages"] =
        first?.role === "system"
          ? [{ role: "system", content: `${first.content}\n\n${note}` }, ...req.messages.slice(1)]
          : [{ role: "system", content: note }, ...req.messages];
    }
    return body;
  }

  async function call(req: ChatRequest, ctl: AbortController): Promise<unknown> {
    let res: Response;
    try {
      res = await doFetch(GATEWAY_URL, {
        method: "POST",
        headers: { Authorization: opts.apiKey, "Content-Type": "application/json" },
        body: JSON.stringify(buildBody(req)),
        signal: ctl.signal,
      });
    } catch (err) {
      if (ctl.signal.aborted) throw fail("timeout", `the LLM Gateway did not answer within ${timeoutMs / 1000} s`);
      throw fail("unavailable", `the LLM Gateway could not be reached: ${redact(err, opts.apiKey)}`);
    }
    if (res.status === 429) {
      throw fail("rate-limited", "the LLM Gateway rate limit was hit", parseRetryAfter(res.headers.get("retry-after"), now()));
    }
    if (!res.ok) throw fail("unavailable", `the LLM Gateway answered ${res.status}`);
    let body: unknown;
    try {
      body = await res.json();
    } catch {
      if (ctl.signal.aborted) throw fail("timeout", `the LLM Gateway did not answer within ${timeoutMs / 1000} s`);
      throw fail("bad-response", "the LLM Gateway answer was not JSON");
    }
    const content = (body as { choices?: { message?: { content?: unknown } }[] })?.choices?.[0]?.message?.content;
    if (typeof content !== "string") throw fail("bad-response", "the LLM Gateway answer has no message content");
    try {
      return parseJsonReply(content);
    } catch {
      throw fail("bad-response", "the model did not return valid JSON");
    }
  }

  return {
    async chat(req) {
      for (let attempt = 1; ; attempt++) {
        try {
          return await once(req);
        } catch (err) {
          if (!(err instanceof GatewayError) || err.kind !== "rate-limited" || attempt >= maxTries) throw err;
          const wait = err.retryAfterSeconds !== undefined ? err.retryAfterSeconds * 1000 : defaultBackoffMs * attempt;
          await sleep(Math.min(wait, maxWaitMs));
        }
      }
    },
  };
}
