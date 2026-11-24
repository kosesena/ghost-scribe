// Proves: 9.38 (villa loading, fallback, one URL, no fetch from the flat view)
// @vitest-environment jsdom
import * as THREE from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { demoVisitAt } from "../client/room/demoVisit";
import { FlatView } from "../client/room/FlatView";
import { createCrowd } from "../client/room/crowd";
import { CODED_LOBBY_ANCHORS } from "../client/room/props";
import { LOBBY_OFFSET_X } from "../client/room/shots";
import { createVillaSource, loadVilla, villaMessage, VILLA_LIMITS, VILLA_URL, type VillaDeps, type VillaState } from "../client/room/villa";

function empty(name: string, x: number, z: number): THREE.Object3D {
  const o = new THREE.Object3D();
  o.name = name;
  o.position.set(x, 0, z);
  return o;
}
/** A small stand-in for villa.glb: all anchors plus one box. */
function fakeScene(drop: string[] = [], extraTriangles = 0): THREE.Group {
  const g = new THREE.Group();
  const nodes = [empty("gate", 0, 13), ...[0, 1, 2, 3].map((i) => empty(`path_${i}`, 0, 10 - i * 3)), ...[0, 1, 2, 3].map((i) => empty(`bench_${i}`, 4 + i, 2)), ...[0, 1, 2].map((i) => empty(`pet_${i}`, 5 + i, 4)), empty("villa_door", 0, -1)];
  for (const n of nodes) if (!drop.includes(n.name)) g.add(n);
  g.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial()));
  if (extraTriangles) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(extraTriangles * 9), 3));
    g.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial()));
  }
  return g;
}
const okResponse = (bytes = 1000, headers: Record<string, string> = {}) => ({
  ok: true,
  status: 200,
  headers: new Headers(headers),
  arrayBuffer: async () => new ArrayBuffer(bytes),
});
const deps = (over: Partial<VillaDeps> = {}): VillaDeps => ({
  fetch: vi.fn(async () => okResponse()),
  parse: vi.fn(async () => ({ scene: fakeScene() })),
  ...over,
});

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  cleanup();
});

describe("loadVilla", () => {
  it("decodes, validates, places the villa at the lobby offset and returns world anchors", async () => {
    const d = deps();
    const m = await loadVilla(d);
    expect(m.group.position.x).toBe(LOBBY_OFFSET_X);
    expect(m.anchors.path).toHaveLength(4);
    expect(m.anchors.benches).toHaveLength(4);
    expect(m.anchors.pets).toHaveLength(3);
    expect(m.anchors.gate).toEqual({ x: LOBBY_OFFSET_X, y: 0, z: 13 });
    expect(m.anchors.door.x).toBe(LOBBY_OFFSET_X);
    expect(m.triangles).toBe(12);
    expect(m.drawCalls).toBe(1);
  });

  it("asks for one URL on this origin and nothing else", async () => {
    const d = deps();
    await loadVilla(d);
    const calls = (d.fetch as ReturnType<typeof vi.fn>).mock.calls;
    expect(calls).toHaveLength(1);
    expect(calls[0]![0]).toBe(VILLA_URL);
    expect(String(calls[0]![0])).not.toMatch(/^(https?:)?\/\//);
    expect(calls[0]![1]).toMatchObject({ credentials: "same-origin" });
  });

  it("times out after 15 s", async () => {
    const d = deps({ fetch: vi.fn(() => new Promise(() => undefined)) as VillaDeps["fetch"] });
    const p = loadVilla(d);
    const seen = p.then(() => "ok", (e: Error) => e.message);
    await vi.advanceTimersByTimeAsync(VILLA_LIMITS.timeoutMs - 1);
    await vi.advanceTimersByTimeAsync(2);
    expect(await seen).toBe("timed out");
  });

  it("refuses a file over 3 MB by header and by body", async () => {
    await expect(loadVilla(deps({ fetch: vi.fn(async () => okResponse(10, { "content-length": String(VILLA_LIMITS.bytes + 1) })) }))).rejects.toThrow("too large");
    const parse = vi.fn(async () => ({ scene: fakeScene() }));
    await expect(loadVilla(deps({ fetch: vi.fn(async () => okResponse(VILLA_LIMITS.bytes + 1)), parse }))).rejects.toThrow("too large");
    expect(parse).not.toHaveBeenCalled();
    await expect(loadVilla(deps({ fetch: vi.fn(async () => okResponse(VILLA_LIMITS.bytes)) }))).resolves.toBeTruthy();
  });

  it("reports a missing file, a failed request and a decode error", async () => {
    await expect(loadVilla(deps({ fetch: vi.fn(async () => ({ ...okResponse(), ok: false, status: 404 })) }))).rejects.toThrow("file not found");
    await expect(loadVilla(deps({ fetch: vi.fn(async () => { throw new TypeError("offline"); }) }))).rejects.toThrow("file not found");
    await expect(loadVilla(deps({ parse: vi.fn(async () => { throw new Error("bad meshopt"); }) }))).rejects.toThrow("decode error");
  });

  it("reports an incomplete model: each required anchor, too few benches, too many triangles", async () => {
    for (const missing of ["gate", "villa_door", "path_2", "bench_3", "pet_2"]) {
      await expect(loadVilla(deps({ parse: async () => ({ scene: fakeScene([missing]) }) }))).rejects.toThrow("model incomplete");
    }
    await expect(loadVilla(deps({ parse: async () => ({ scene: fakeScene([], VILLA_LIMITS.triangles + 1) }) }))).rejects.toThrow("model incomplete");
  });
});

describe("villa source and the lobby in each state", () => {
  it("goes loading to ready once and does not fetch again", async () => {
    const states: VillaState[] = [];
    const d = deps();
    const src = createVillaSource((s) => states.push(s), d);
    await Promise.all([src.start(), src.start()]);
    expect(states.map((s) => s.status)).toEqual(["loading", "ready"]);
    expect(d.fetch).toHaveBeenCalledTimes(1);
    expect(src.model()?.group).toBeTruthy();
  });

  it("ends failed with one reason line and never retries", async () => {
    const states: VillaState[] = [];
    const d = deps({ parse: async () => { throw new Error("x"); } });
    const src = createVillaSource((s) => states.push(s), d);
    await src.start();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(src.state()).toEqual({ status: "failed", reason: "decode error" });
    expect(d.fetch).toHaveBeenCalledTimes(1);
    expect(villaMessage(src.state())).toMatch(/^The clinic model could not be shown \(decode error\)\. Showing the simple lobby\.$/);
    expect(villaMessage({ status: "loading" })).toBe("Loading the clinic...");
    expect(villaMessage({ status: "ready" })).toBe("");
  });

  it("a timeout becomes failed state, not an exception", async () => {
    const src = createVillaSource(() => undefined, deps({ fetch: vi.fn(() => new Promise(() => undefined)) as VillaDeps["fetch"] }));
    const done = src.start();
    await vi.advanceTimersByTimeAsync(VILLA_LIMITS.timeoutMs + 1);
    await done;
    expect(src.state()).toEqual({ status: "failed", reason: "timed out" });
  });

  it("Begin works while loading, after failure and after the swap (the crowd runs on either table)", async () => {
    const crowd = createCrowd(CODED_LOBBY_ANCHORS, 5);
    expect(crowd.begin()).not.toBeNull(); // loading: coded anchors
    const failed = createCrowd(CODED_LOBBY_ANCHORS, 6);
    failed.tick(30, true);
    expect(() => failed.begin()).not.toThrow();
    const ready = createCrowd(CODED_LOBBY_ANCHORS, 7);
    ready.retarget((await loadVilla(deps())).anchors);
    expect(ready.begin()).not.toBeNull();
  });

  it("disposes the villa geometry", async () => {
    const src = createVillaSource(() => undefined, deps());
    await src.start();
    const mesh = src.model()!.group.children.find((c) => (c as THREE.Mesh).isMesh) as THREE.Mesh;
    const spy = vi.spyOn(mesh.geometry, "dispose");
    src.dispose();
    expect(spy).toHaveBeenCalled();
    expect(src.model()).toBeUndefined();
  });
});

describe("flat view", () => {
  it("never requests the villa file", () => {
    const f = vi.fn(async () => okResponse());
    vi.stubGlobal("fetch", f);
    const d = demoVisitAt("idle");
    render(<FlatView visit={d.visit} warnings={d.warnings} />);
    expect(f).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
