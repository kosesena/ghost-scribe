// Villa model loader (design 12.15; Req 11.24, 11.25). The only file in client/ that may use GLTFLoader and
// MeshoptDecoder, and only for the one URL below (tests/room-imports.test.ts). Loaded by the scene chunk, never
// by the flat view. Any failure keeps the coded lobby: state "failed", one line with the reason, no retry.
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { LOBBY_OFFSET_X, VILLA_EXAM_FRONT_Z } from "./shots";
import type { AnchorTable } from "./crowd";

export const VILLA_URL = "/models/villa.glb";
export const VILLA_LIMITS = { bytes: 3 * 1024 * 1024, timeoutMs: 15_000, triangles: 60_000, drawCalls: 40 };
/** Fewest anchors the loader accepts. The shipped file has 7 path points, 4 benches and 3 pet spots. */
export const VILLA_MIN = { path: 3, benches: 4, pets: 3 };
export const LOADING_TEXT = "Loading the clinic...";

export type VillaState = { status: "loading" } | { status: "ready" } | { status: "failed"; reason: string };
export interface VillaModel {
  /** The glTF scene, already placed at the lobby offset. */
  group: THREE.Group;
  /** Anchor table in world coordinates. */
  anchors: AnchorTable;
  triangles: number;
  drawCalls: number;
}

/** One-line message for the status line. */
export function villaMessage(s: VillaState): string {
  if (s.status === "loading") return LOADING_TEXT;
  if (s.status === "failed") return `The clinic model could not be shown (${s.reason}). Showing the simple lobby.`;
  return "";
}

export interface VillaDeps {
  fetch?: (url: string, init?: { signal?: AbortSignal; credentials?: "same-origin" }) => Promise<Pick<Response, "ok" | "status" | "headers" | "arrayBuffer">>;
  /** Decode a binary glTF. Default: GLTFLoader with the bundled MeshoptDecoder. */
  parse?: (data: ArrayBuffer) => Promise<{ scene: THREE.Group }>;
  setTimeout?: (fn: () => void, ms: number) => unknown;
  clearTimeout?: (id: unknown) => void;
}

class VillaError extends Error {}

function defaultParse(data: ArrayBuffer): Promise<{ scene: THREE.Group }> {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  return new Promise((resolve, reject) => loader.parse(data, "", (g) => resolve(g), (e) => reject(e)));
}

function numbered(root: THREE.Object3D, prefix: string): THREE.Object3D[] {
  const out: THREE.Object3D[] = [];
  for (let i = 0; ; i++) {
    const n = root.getObjectByName(`${prefix}_${i}`);
    if (!n) return out;
    out.push(n);
  }
}
const world = (o: THREE.Object3D) => {
  const v = new THREE.Vector3();
  o.getWorldPosition(v);
  return { x: v.x, y: v.y, z: v.z };
};

/** Read the anchor empties. Throws VillaError("model incomplete") when one is missing or too few. */
export function readAnchors(root: THREE.Object3D): AnchorTable {
  root.updateMatrixWorld(true);
  const gate = root.getObjectByName("gate");
  const door = root.getObjectByName("villa_door");
  const path = numbered(root, "path");
  const benches = numbered(root, "bench");
  const pets = numbered(root, "pet");
  if (!gate || !door || path.length < VILLA_MIN.path || benches.length < VILLA_MIN.benches || pets.length < VILLA_MIN.pets) {
    throw new VillaError("model incomplete");
  }
  const pathPts = path.map(world);
  const seat = (b: THREE.Object3D) => {
    const position = world(b);
    const q = b.getWorldQuaternion(new THREE.Quaternion());
    if (Math.abs(q.w) < 0.9999) {
      const f = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
      return { position, facing: Math.atan2(f.x, f.z) };
    }
    // No rotation authored: face the nearest path point.
    const near = pathPts.reduce((a, p) => (Math.hypot(p.x - position.x, p.z - position.z) < Math.hypot(a.x - position.x, a.z - position.z) ? p : a));
    return { position, facing: Math.atan2(near.x - position.x, near.z - position.z) };
  };
  return { gate: world(gate), path: pathPts, benches: benches.map(seat), pets: pets.map(world), door: world(door) };
}

function count(root: THREE.Object3D): { triangles: number; drawCalls: number } {
  let triangles = 0, drawCalls = 0;
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const g = m.geometry;
    triangles += (g.index ? g.index.count : g.getAttribute("position").count) / 3;
    drawCalls += Array.isArray(m.material) ? m.material.length : 1;
  });
  return { triangles, drawCalls };
}

/** Free geometry, materials and their textures. */
export function disposeVilla(root: THREE.Object3D): void {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.geometry.dispose();
    for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
      for (const v of Object.values(mat)) if (v && (v as THREE.Texture).isTexture) (v as THREE.Texture).dispose();
      mat.dispose();
    }
  });
}

/** Fetch, check, decode and validate. Rejects with a VillaError whose message is the reason. */
export async function loadVilla(deps: VillaDeps = {}): Promise<VillaModel> {
  const doFetch = deps.fetch ?? ((url, init) => fetch(url, init));
  const parse = deps.parse ?? defaultParse;
  const setT = deps.setTimeout ?? ((fn, ms) => setTimeout(fn, ms));
  const clearT = deps.clearTimeout ?? ((id) => clearTimeout(id as ReturnType<typeof setTimeout>));
  const abort = new AbortController();
  let timer: unknown;
  const timeout = new Promise<never>((_, reject) => {
    timer = setT(() => {
      abort.abort();
      reject(new VillaError("timed out"));
    }, VILLA_LIMITS.timeoutMs);
  });
  const work = (async (): Promise<VillaModel> => {
    let res;
    try {
      res = await doFetch(VILLA_URL, { signal: abort.signal, credentials: "same-origin" });
    } catch {
      throw new VillaError("file not found");
    }
    if (!res.ok) throw new VillaError("file not found");
    const declared = Number(res.headers.get("content-length"));
    if (declared > VILLA_LIMITS.bytes) throw new VillaError("too large");
    let data: ArrayBuffer;
    try {
      data = await res.arrayBuffer();
    } catch {
      throw new VillaError("file not found");
    }
    if (data.byteLength > VILLA_LIMITS.bytes) throw new VillaError("too large");
    let gltf;
    try {
      gltf = await parse(data);
    } catch {
      throw new VillaError("decode error");
    }
    const group = gltf.scene;
    const anchors = readAnchors(group);
    const stats = count(group);
    if (stats.triangles > VILLA_LIMITS.triangles || stats.drawCalls > VILLA_LIMITS.drawCalls) {
      disposeVilla(group);
      throw new VillaError("model incomplete");
    }
    // The exam room lives inside the villa (Sena, 24 Nov): align the villa's `exam_slot` (front edge centre
    // of the empty slot) with the front edge of the coded exam room, then read the anchors again in world
    // coordinates. Without the anchor, fall back to the old lobby offset.
    const slot = group.getObjectByName("exam_slot");
    if (slot) {
      group.updateMatrixWorld(true);
      const p = slot.getWorldPosition(slot.position.clone());
      group.position.set(-p.x, 0, VILLA_EXAM_FRONT_Z - p.z);
    } else group.position.x += LOBBY_OFFSET_X;
    return { group, anchors: readAnchors(group), ...stats };
  })();
  work.catch(() => undefined); // a late failure after the timeout is already reported
  try {
    return await Promise.race([work, timeout]);
  } finally {
    clearT(timer);
  }
}

export interface VillaSource {
  state(): VillaState;
  model(): VillaModel | undefined;
  /** Start once; later calls return the same promise. Never rejects: a failure becomes state "failed". */
  start(): Promise<void>;
  dispose(): void;
}

export function createVillaSource(onState: (s: VillaState) => void, deps: VillaDeps = {}): VillaSource {
  let state: VillaState = { status: "loading" };
  let model: VillaModel | undefined;
  let started: Promise<void> | undefined;
  let disposed = false;
  const set = (s: VillaState) => {
    state = s;
    if (!disposed) onState(s);
  };
  return {
    state: () => state,
    model: () => model,
    start() {
      started ??= (async () => {
        set({ status: "loading" });
        try {
          const m = await loadVilla(deps);
          if (disposed) {
            disposeVilla(m.group);
            return;
          }
          model = m;
          set({ status: "ready" });
        } catch (e) {
          set({ status: "failed", reason: e instanceof VillaError ? e.message : "file not found" });
        }
      })();
      return started;
    },
    dispose() {
      disposed = true;
      if (model) disposeVilla(model.group);
      model = undefined;
    },
  };
}
