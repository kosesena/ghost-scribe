// Proves: 9.13 (WebGL check, context-loss timer, frame-rate watch, dynamic scene import)
import { describe, expect, it, vi } from "vitest";
import { createFpsMonitor, hasWebGL, loadScene, watchContext, type Timers } from "../client/room/capability";

function fakeTimers() {
  let now = 0;
  const pending = new Map<number, { at: number; fn: () => void }>();
  let id = 0;
  const timers: Timers = {
    setTimeout(fn, ms) {
      pending.set(++id, { at: now + ms, fn });
      return id;
    },
    clearTimeout(h) {
      pending.delete(h as number);
    },
  };
  return {
    timers,
    advance(ms: number) {
      now += ms;
      for (const [k, t] of [...pending]) if (t.at <= now) (pending.delete(k), t.fn());
    },
  };
}

function fakeCanvas() {
  const l = new Map<string, (e: Event) => void>();
  return {
    addEventListener: (n: string, f: (e: Event) => void) => void l.set(n, f),
    removeEventListener: (n: string) => void l.delete(n),
    emit: (n: string) => l.get(n)?.({ preventDefault() {} } as never),
    has: (n: string) => l.has(n),
  };
}

describe("hasWebGL", () => {
  it("true when webgl2 context exists, false when null or throwing", () => {
    expect(hasWebGL({ createElement: () => ({ getContext: () => ({}) }) as never })).toBe(true);
    expect(hasWebGL({ createElement: () => ({ getContext: () => null }) as never })).toBe(false);
    expect(hasWebGL({ createElement: () => ({ getContext: () => { throw new Error("x"); } }) as never })).toBe(false);
  });
});

describe("watchContext", () => {
  it("fails after 3 s without restore", () => {
    const c = fakeCanvas();
    const t = fakeTimers();
    const fail = vi.fn();
    watchContext(c as never, fail, t.timers);
    c.emit("webglcontextlost");
    t.advance(2999);
    expect(fail).not.toHaveBeenCalled();
    t.advance(1);
    expect(fail).toHaveBeenCalledTimes(1);
  });

  it("does not fail when restored in time", () => {
    const c = fakeCanvas();
    const t = fakeTimers();
    const fail = vi.fn();
    watchContext(c as never, fail, t.timers);
    c.emit("webglcontextlost");
    t.advance(1500);
    c.emit("webglcontextrestored");
    t.advance(10_000);
    expect(fail).not.toHaveBeenCalled();
  });

  it("stop removes listeners and cancels the timer", () => {
    const c = fakeCanvas();
    const t = fakeTimers();
    const fail = vi.fn();
    const stop = watchContext(c as never, fail, t.timers);
    c.emit("webglcontextlost");
    stop();
    t.advance(5000);
    expect(fail).not.toHaveBeenCalled();
    expect(c.has("webglcontextlost")).toBe(false);
  });
});

describe("createFpsMonitor", () => {
  const run = (m: ReturnType<typeof createFpsMonitor>, fps: number, fromMs: number, toMs: number) => {
    for (let t = fromMs; t <= toMs; t += 1000 / fps) m.frame(t);
  };

  it("fires once when under 24 fps for 5 s", () => {
    const low = vi.fn();
    const m = createFpsMonitor(low);
    run(m, 15, 0, 4000);
    expect(low).not.toHaveBeenCalled();
    run(m, 15, 4000, 8000);
    expect(low).toHaveBeenCalledTimes(1);
    run(m, 15, 8000, 12000);
    expect(low).toHaveBeenCalledTimes(1);
  });

  it("does not fire at 60 fps", () => {
    const low = vi.fn();
    run(createFpsMonitor(low), 60, 0, 20000);
    expect(low).not.toHaveBeenCalled();
  });

  it("a recovery resets the window", () => {
    const low = vi.fn();
    const m = createFpsMonitor(low);
    run(m, 15, 0, 4000);
    run(m, 60, 4000, 6000);
    run(m, 15, 6000, 9000);
    expect(low).not.toHaveBeenCalled();
  });

  it("reset forgets a slow stretch", () => {
    const low = vi.fn();
    const m = createFpsMonitor(low);
    run(m, 15, 0, 4000);
    m.reset();
    run(m, 15, 30000, 33000);
    expect(low).not.toHaveBeenCalled();
  });
});

describe("loadScene", () => {
  it("does not import the scene when WebGL is missing", async () => {
    const importer = vi.fn();
    expect(await loadScene(importer, () => false)).toEqual({ ok: false, reason: "no-webgl" });
    expect(importer).not.toHaveBeenCalled();
  });

  it("imports the scene when WebGL exists", async () => {
    const mod = { start: vi.fn() };
    expect(await loadScene(async () => mod as never, () => true)).toEqual({ ok: true, scene: mod });
  });

  it("reports a failed import as scene-error", async () => {
    const r = await loadScene(async () => { throw new Error("boom"); }, () => true);
    expect(r).toEqual({ ok: false, reason: "scene-error" });
  });
});
