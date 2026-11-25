import { describe, expect, it, vi } from "vitest";
import { createGateway, GatewayError, parseRetryAfter } from "../server/llm";

const KEY = "test-key-0123456789abcdef";
const ok = (content: unknown) =>
  new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(content) } }] }), { status: 200 });

function setup(responses: (() => Response | Promise<Response>)[], extra = {}) {
  const calls: { url: string; init: RequestInit }[] = [];
  let i = 0;
  const f = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init! });
    return responses[Math.min(i++, responses.length - 1)]!();
  });
  const sleeps: number[] = [];
  let t = 0;
  const gw = createGateway({
    apiKey: KEY,
    model: "m",
    fetch: f as unknown as typeof fetch,
    now: () => t,
    sleep: async (ms) => {
      sleeps.push(ms);
      t += ms;
    },
    ...extra,
  });
  return { gw, calls, sleeps, f };
}
const req = { messages: [{ role: "user" as const, content: "hi" }], schemaName: "s", schema: { type: "object" } };

describe("gateway client", () => {
  it("Proves 4.3: sends temperature 0 and the JSON schema to the Gateway", async () => {
    const { gw, calls } = setup([() => ok({ a: 1 })]);
    expect(await gw.chat(req)).toEqual({ a: 1 });
    expect(calls[0]!.url).toBe("https://llm-gateway.assemblyai.com/v1/chat/completions");
    const body = JSON.parse(String(calls[0]!.init.body));
    expect(body.temperature).toBe(0);
    expect(body.response_format).toEqual({ type: "json_schema", json_schema: { name: "s", schema: { type: "object" } } });
  });

  it("Proves 9.10: the 31st call in a minute waits for a free slot", async () => {
    const { gw, sleeps } = setup([() => ok({})]);
    for (let n = 0; n < 31; n++) await gw.chat(req);
    expect(sleeps).toHaveLength(1);
    expect(sleeps[0]).toBe(60_000);
  });

  it("Proves 9.10: a call that outlasts the timeout is aborted and reported as a timeout", async () => {
    const f = vi.fn((_u: unknown, init?: RequestInit) => new Promise<Response>((_r, rej) => init!.signal!.addEventListener("abort", () => rej(new Error("aborted")))));
    const gw = createGateway({ apiKey: KEY, model: "m", fetch: f as unknown as typeof fetch, timeoutMs: 20 });
    await expect(gw.chat(req)).rejects.toMatchObject({ kind: "timeout" });
  });

  it("Proves 4.13: 429 waits for Retry-After and retries, then succeeds", async () => {
    const { gw, sleeps, f } = setup([() => new Response("", { status: 429, headers: { "Retry-After": "3" } }), () => ok({ b: 2 })]);
    expect(await gw.chat(req)).toEqual({ b: 2 });
    expect(sleeps).toEqual([3000]);
    expect(f).toHaveBeenCalledTimes(2);
  });

  it("Proves 4.13: gives up after 3 tries on 429", async () => {
    const { gw, f } = setup([() => new Response("", { status: 429 })]);
    await expect(gw.chat(req)).rejects.toMatchObject({ kind: "rate-limited" });
    expect(f).toHaveBeenCalledTimes(3);
  });

  it("Proves 4.14: 5xx and network errors are 'unavailable', without the key", async () => {
    const a = setup([() => new Response("", { status: 503 })]);
    await expect(a.gw.chat(req)).rejects.toMatchObject({ kind: "unavailable" });
    const b = setup([() => Promise.reject(new Error(`boom ${KEY}`))]);
    const err = await b.gw.chat(req).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(GatewayError);
    expect((err as Error).message).not.toContain(KEY);
  });

  it("Proves 4.4: a model answer that is not JSON is a bad response", async () => {
    const { gw } = setup([() => new Response(JSON.stringify({ choices: [{ message: { content: "no json" } }] }))]);
    await expect(gw.chat(req)).rejects.toMatchObject({ kind: "bad-response" });
  });

  it("parses Retry-After as seconds or an HTTP date", () => {
    expect(parseRetryAfter("7", 0)).toBe(7);
    expect(parseRetryAfter(new Date(10_000).toUTCString(), 4_000)).toBe(6);
    expect(parseRetryAfter("soon", 0)).toBeUndefined();
    expect(parseRetryAfter(null, 0)).toBeUndefined();
  });
});
