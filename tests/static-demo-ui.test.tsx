// Proves: Req 15.4 (WavPlayer position and silent fallback), 15.6 (note sentence, no Try again), 15.8 (no microphone
// or live choice), 15.9 (the notice), 15.1 (the app runs on the bundled data)
// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { App } from "../client/App";
import { WavPlayer } from "../client/audio/player";
import { DemoPicker, LobbyPanel, NoteEditor, RecordedDemoNotice } from "../client/panels";
import { demoVisitAt } from "../client/room/demoVisit";
import { createStaticFetch, staticDemoData } from "../client/staticDemo";

afterEach(cleanup);
const idle = demoVisitAt("idle");
const ended = demoVisitAt("ended");

describe("recorded demo panels", () => {
  it("hides the microphone and the transcript-only button but lists the three visits (Req 15.8)", () => {
    const onSelect = vi.fn();
    render(<DemoPicker visit={idle.visit} warnings={[]} recordedDemo demoPicker={{ selected: "visit-1", onSelect, onReplay: vi.fn() }} />);
    expect(screen.queryByText(/microphone/i)).toBeNull();
    expect(screen.queryByRole("button", { name: /transcript only/i })).toBeNull();
    expect(screen.getAllByRole("radio")).toHaveLength(3);
  });

  it("keeps the microphone choice without the flag (Req 15.1)", () => {
    render(<LobbyPanel visit={idle.visit} warnings={[]} demoPicker={{ selected: undefined, onSelect: vi.fn(), onReplay: vi.fn() }} />);
    expect(screen.getByText(/Live microphone/)).toBeTruthy();
  });

  it("says the note is built from the chart and offers no Try again (Req 15.6)", () => {
    render(<NoteEditor visit={ended.visit} warnings={[]} noteStatus="chart" onTryAgain={vi.fn()} onSign={vi.fn()} />);
    expect(screen.getByText(/built from the chart/i)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });

  it("shows the notice as text (Req 15.9)", () => {
    render(<RecordedDemoNotice />);
    expect(screen.getByRole("note").textContent).toMatch(/Recorded demo/);
  });
});

describe("App in the static build (Req 15.1, 15.8, 15.9)", () => {
  it("shows the notice and never offers the microphone", async () => {
    const data = staticDemoData();
    render(<App staticDemo={{ data, api: createStaticFetch(data) }} />);
    expect(screen.getByRole("note").textContent).toMatch(/Recorded demo/);
    await waitFor(() => expect(document.body.textContent).toMatch(/Ghost Scribe/));
    expect(document.body.textContent).not.toMatch(/Live microphone|use my microphone|\(microphone\)|transcript only/i);
  });
});

describe("WavPlayer (Req 15.4)", () => {
  it("reads the position from the audio context and stops it", async () => {
    const ctx = {
      currentTime: 10,
      destination: {},
      decodeAudioData: vi.fn(async () => ({})),
      createBufferSource: () => ({ buffer: null, connect: vi.fn(), start: vi.fn(), stop: vi.fn() }),
      close: vi.fn(async () => {}),
    };
    const player = new WavPlayer(new ArrayBuffer(8), { audioContext: () => ctx as unknown as AudioContext });
    expect(player.positionMs()).toBe(0);
    await player.start();
    ctx.currentTime = 12.5;
    expect(player.positionMs()).toBe(2500);
    await player.stop();
    expect(ctx.close).toHaveBeenCalled();
  });

  it("runs silent on the wall clock without Web Audio or when the file cannot be decoded", async () => {
    let wall = 1000;
    const none = new WavPlayer(new ArrayBuffer(8), { audioContext: undefined, wallMs: () => wall });
    await none.start();
    wall = 1750;
    expect(none.positionMs()).toBe(750);

    const bad = {
      currentTime: 0,
      decodeAudioData: async () => {
        throw new Error("bad data");
      },
      close: async () => {},
    };
    const failing = new WavPlayer(new ArrayBuffer(8), { audioContext: () => bad as unknown as AudioContext, wallMs: () => wall });
    await failing.start();
    wall = 2000;
    expect(failing.positionMs()).toBe(250);
  });
});
