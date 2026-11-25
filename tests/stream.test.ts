// Proves: Req 2.1, 2.2, 2.3, 2.5, 2.6 (token, URL, Begin check, turns), 3.8 and 2.9 (UpdateConfiguration, no reconnect),
// 2.10, 2.11, 9.4 (reconnect, fresh token, epoch ids), 1.4 (end-visit sequence)
import { describe, expect, it } from "vitest";
import { EPOCH_STRIDE, StreamClient, buildStreamUrl, endVisit, type StreamEvent, type StreamStatus } from "../client/stream";
import { FakeServer, fakeTokenFetch, tick, turnMsg } from "./fakes/fakeStream";

function setup(over: { fail?: boolean; terms?: string[]; delays?: number[] } = {}) {
  const server = new FakeServer();
  const token = fakeTokenFetch(over.fail ? { fail: true } : {});
  const events: StreamEvent[] = [];
  const statuses: StreamStatus[] = [];
  const sleeps: number[] = [];
  const client = new StreamClient({
    keyTerms: over.terms ?? ["warfarin"],
    onEvent: (e) => events.push(e),
    onStatus: (s) => statuses.push(s),
    connect: server.connect,
    fetch: token.fn,
    sleep: async (ms) => void sleeps.push(ms),
    ...(over.delays ? { reconnectDelaysMs: over.delays } : {}),
    terminateTimeoutMs: 50,
  });
  return { server, token, events, statuses, sleeps, client };
}

describe("StreamClient start (Req 2.1, 2.2, 2.3)", () => {
  it("fetches a token and opens the socket with the required parameters", async () => {
    const { client, server, token } = setup({ terms: ["warfarin", "penicillin"] });
    await client.start();
    expect(token.calls).toEqual(["/api/token"]);
    const url = new URL(server.last.url);
    expect(url.origin + url.pathname).toBe("wss://streaming.assemblyai.com/v3/ws");
    const q = url.searchParams;
    expect(q.get("speech_model")).toBe("assemblyai-stt-3-7-realtime");
    expect(q.get("domain")).toBe("medical-v1");
    expect(q.get("speaker_labels")).toBe("true");
    expect(q.get("max_speakers")).toBe("2");
    expect(q.get("sample_rate")).toBe("16000");
    expect(q.get("encoding")).toBe("pcm_s16le");
    expect(q.get("min_turn_silence")).toBe("800");
    expect(q.get("max_turn_silence")).toBe("3600");
    expect(q.get("keyterms_prompt")).toBe('["warfarin","penicillin"]'); // JSON string
    expect(q.get("token")).toBe("tok1");
  });

  it("never puts an API key in the URL, only the token", () => {
    expect(buildStreamUrl("abc", [])).not.toContain("keyterms_prompt");
    expect(buildStreamUrl("abc", [])).toContain("token=abc");
  });

  it("rejects and reports an error naming the model when Begin has another model", async () => {
    const { client, server, statuses } = setup();
    server.model = "universal-streaming";
    await expect(client.start()).rejects.toThrow(/universal-streaming/);
    expect(server.last.closed).toBe(true);
    expect(statuses).toContain("error");
    expect(server.sockets).toHaveLength(1); // no reconnect on a start failure
  });

  it("rejects when the token fetch fails and opens no socket", async () => {
    const { client, server } = setup({ fail: true });
    await expect(client.start()).rejects.toThrow(/token/);
    expect(server.sockets).toHaveLength(0);
  });
});

describe("StreamClient turns and audio (Req 2.4, 2.5, 2.6)", () => {
  it("sends frames and maps Turn messages to partial and final events", async () => {
    const { client, server, events } = setup();
    await client.start();
    client.sendAudio(new Uint8Array(1600));
    expect(server.last.frames).toHaveLength(1);
    server.last.emit(turnMsg(0, false, "hel"));
    server.last.emit(turnMsg(0, true, "hello", "B"));
    server.last.emit({ type: "Turn", turn_order: "x" }); // malformed: ignored
    expect(events.map((e) => e.type)).toEqual(["partial", "final"]);
    expect(events[1]!.turn).toEqual({ id: "t0", order: 0, rawSpeakerLabel: "B", text: "hello", startMs: 0 });
  });
});

describe("updateKeyTerms (Req 3.8, 2.9)", () => {
  it("sends one UpdateConfiguration with an array, keeps the socket, and reuses the terms on reconnect", async () => {
    const { client, server } = setup();
    await client.start();
    client.updateKeyTerms(["metformin", "latex"]);
    const sent = server.last.json.filter((m) => m.type === "UpdateConfiguration");
    expect(sent).toEqual([{ type: "UpdateConfiguration", keyterms_prompt: ["metformin", "latex"] }]);
    expect(server.last.closed).toBe(false);
    expect(server.sockets).toHaveLength(1);
    server.last.drop();
    await tick();
    await tick();
    expect(server.sockets).toHaveLength(2);
    expect(new URL(server.last.url).searchParams.get("keyterms_prompt")).toBe('["metformin","latex"]');
  });

  it("an empty list clears the terms", async () => {
    const { client, server } = setup();
    await client.start();
    client.updateKeyTerms([]);
    expect(server.last.json.at(-1)).toEqual({ type: "UpdateConfiguration", keyterms_prompt: [] });
  });
});

describe("reconnect (Req 2.10, 2.11, 9.4)", () => {
  it("reconnects with a fresh token and offsets turn ids when the server restarts turn_order at 0", async () => {
    const { client, server, events, token, statuses, sleeps } = setup();
    await client.start();
    server.last.emit(turnMsg(0, true, "one"));
    server.last.emit(turnMsg(1, true, "two"));
    server.last.drop();
    await tick();
    await tick();
    expect(statuses).toEqual(["connecting", "listening", "reconnecting", "listening"]);
    expect(sleeps).toEqual([1000]);
    expect(token.calls).toHaveLength(2);
    expect(new URL(server.last.url).searchParams.get("token")).toBe("tok2");
    server.last.emit(turnMsg(0, true, "three"));
    const ids = events.map((e) => e.turn.id);
    expect(ids).toEqual(["t0", "t1", `t${EPOCH_STRIDE}`]);
    expect(new Set(ids).size).toBe(3);
  });

  it("tries 3 times with growing delay, then reports an error and keeps working data", async () => {
    const { client, server, statuses, sleeps, token } = setup();
    await client.start();
    server.refuse = 3;
    server.last.drop();
    for (let i = 0; i < 10; i++) await tick();
    expect(sleeps).toEqual([1000, 2000, 4000]);
    expect(token.calls).toHaveLength(4); // first connection plus 3 fresh tokens
    expect(statuses.at(-1)).toBe("error");
    expect(server.sockets).toHaveLength(4);
  });

  it("succeeds on the last attempt", async () => {
    const { client, server, statuses } = setup();
    await client.start();
    server.refuse = 2;
    server.last.drop();
    for (let i = 0; i < 10; i++) await tick();
    expect(statuses.at(-1)).toBe("listening");
  });

  it("does not reconnect after the doctor ended the visit", async () => {
    const { client, server } = setup();
    await client.start();
    await client.terminate();
    server.sockets[0]!.drop();
    await tick();
    expect(server.sockets).toHaveLength(1);
  });
});

describe("end visit (Req 1.4)", () => {
  it("sends Terminate, waits for Termination, stops audio, then drains", async () => {
    const { client, server, statuses } = setup();
    await client.start();
    const order: string[] = [];
    await endVisit({
      stream: { terminate: async () => (order.push("terminate"), client.terminate()) },
      source: { stop: async () => void order.push("stop") },
      drain: async () => void order.push("drain"),
    });
    expect(order).toEqual(["terminate", "stop", "drain"]);
    expect(server.sockets[0]!.json.map((m) => m.type)).toEqual(["Terminate"]);
    expect(server.sockets[0]!.closed).toBe(true);
    expect(statuses.at(-1)).toBe("ended");
  });

  it("gives up waiting for Termination after the timeout", async () => {
    const { client, server } = setup();
    server.autoTermination = false;
    await client.start();
    await client.terminate();
    expect(server.sockets[0]!.closed).toBe(true);
  });

  it("drops audio frames once ending", async () => {
    const { client, server } = setup();
    await client.start();
    const done = client.terminate();
    client.sendAudio(new Uint8Array(10));
    await done;
    expect(server.sockets[0]!.frames).toHaveLength(0);
  });
});
