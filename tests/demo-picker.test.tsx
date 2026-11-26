// Proves: Req 8.2 (pick a demo, Begin streams that file through the same stream), 8.5 (only the audio source differs),
// 8.8 (transcript-only replay control), 8.2 in both views (the picker is in the lobby and in the flat view)
// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { FileSource } from "../client/audio";
import { DemoError, fetchDemoAudio, fetchDemoTurns } from "../client/demo";
import { createPipeline } from "../client/pipeline";
import { createStore } from "../client/store";
import { DemoPicker, LobbyPanel } from "../client/panels/placeholders";
import { demoVisitAt } from "../client/room/demoVisit";
import { FlatView } from "../client/room/FlatView";
import { fakeApi } from "./fakes/fakeApi";
import { FakeServer } from "./fakes/fakeStream";

/** A 16 kHz mono 16-bit WAV of silence. */
function makeWav(samples: number): Uint8Array {
  const buf = new Uint8Array(44 + samples * 2);
  const v = new DataView(buf.buffer);
  const tag = (at: number, t: string) => [...t].forEach((c, i) => (buf[at + i] = c.charCodeAt(0)));
  tag(0, "RIFF");
  v.setUint32(4, 36 + samples * 2, true);
  tag(8, "WAVE");
  tag(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, 16000, true);
  v.setUint32(28, 32000, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  tag(36, "data");
  v.setUint32(40, samples * 2, true);
  return buf;
}

afterEach(cleanup);
const idle = demoVisitAt("idle");

describe("DemoPicker", () => {
  it("lists the three demos and the microphone, and reports the choice", () => {
    const onSelect = vi.fn();
    const onReplay = vi.fn();
    render(<DemoPicker visit={idle.visit} warnings={[]} demoPicker={{ selected: undefined, onSelect, onReplay }} />);
    expect(screen.getAllByRole("radio")).toHaveLength(4);
    expect((screen.getByRole("radio", { name: "Live microphone" }) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByRole("button", { name: "Replay transcript only" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("radio", { name: /Visit 2/ }));
    expect(onSelect).toHaveBeenCalledWith("visit-2");
  });

  it("replays the selected demo", () => {
    const onReplay = vi.fn();
    render(<DemoPicker visit={idle.visit} warnings={[]} demoPicker={{ selected: "visit-1", onSelect: () => {}, onReplay }} />);
    fireEvent.click(screen.getByRole("button", { name: "Replay transcript only" }));
    expect(onReplay).toHaveBeenCalled();
  });

  it("is in the lobby panel and the flat view, and gone once a visit runs", () => {
    const { unmount } = render(<LobbyPanel visit={idle.visit} warnings={[]} />);
    expect(screen.getByRole("region", { name: "Demo visits" })).toBeTruthy();
    unmount();
    render(<FlatView visit={idle.visit} warnings={[]} demoPicker={{ selected: "visit-3", onSelect: () => {}, onReplay: () => {} }} />);
    expect((screen.getByRole("radio", { name: /Visit 3/ }) as HTMLInputElement).checked).toBe(true);
    cleanup();
    const live = demoVisitAt("listening");
    render(<FlatView visit={live.visit} warnings={live.warnings} />);
    expect(screen.queryByRole("region", { name: "Demo visits" })).toBeNull();
  });
});

describe("demo files and Begin with a file", () => {
  it("streams a WAV file through the same socket as the microphone (Req 8.2, 8.5)", async () => {
    const server = new FakeServer();
    const api = fakeApi();
    const store = createStore();
    const pipeline = createPipeline({ store, fetch: api.fn, connect: server.connect, sleep: async () => {}, terminateTimeoutMs: 50 });
    await pipeline.loadClinic();
    pipeline.enterClinic();
    const wav = makeWav(16000 * 2); // two seconds
    expect(await pipeline.begin({ source: new FileSource(wav, { speed: 1000, sleep: async () => {} }), demo: "visit-1" })).toBe(true);
    await new Promise((r) => setTimeout(r, 10));
    expect(server.last.frames.length).toBe(40); // 2 s of 50 ms frames
    expect(api.count("/api/token")).toBe(1);
    expect(store.getState().visit.demo).toBe("visit-1");
  });

  it("names the problem when the audio or the turns are missing", async () => {
    const missing = (async () => new Response("no", { status: 404 })) as typeof fetch;
    await expect(fetchDemoAudio("visit-1", missing)).rejects.toThrow(DemoError);
    await expect(fetchDemoTurns("visit-1", missing)).rejects.toThrow(DemoError);
    const ok = (async () => new Response(JSON.stringify([{ id: "t0", order: 0, rawSpeakerLabel: "A", text: "Hi.", startMs: 0 }]))) as typeof fetch;
    expect(await fetchDemoTurns("visit-1", ok)).toHaveLength(1);
  });
});
