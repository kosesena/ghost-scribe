// Capability checks and fallback triggers (design 12.6, 12.7; Req 11.13, 11.16). No three import.

export type FallbackReason = "no-webgl" | "scene-error" | "context-lost" | "low-fps";

export const REASON_TEXT: Record<FallbackReason, string> = {
  "no-webgl": "3D view unavailable: this browser has no WebGL. Showing the flat view.",
  "scene-error": "3D view failed to start. Showing the flat view.",
  "context-lost": "3D view lost its graphics context. Showing the flat view.",
  "low-fps": "3D view is running slowly. The flat view may be smoother.",
};

/** Kiro's line above each 3D fallback notice (see KIRO_QUIP in panels/ErrorSurface.tsx). */
export const REASON_QUIP: Record<FallbackReason, string> = {
  "no-webgl": "Kiro: This browser can't see ghosts in 3D.",
  "scene-error": "Kiro: The haunted house didn't quite materialise.",
  "context-lost": "Kiro: The lights flickered. Classic haunted house.",
  "low-fps": "Kiro: My haunted house is a little heavy for this computer.",
};

export const CONTEXT_RESTORE_MS = 3000;
export const MIN_FPS = 24;
export const LOW_FPS_WINDOW_MS = 5000;

export function hasWebGL(doc: Pick<Document, "createElement"> = document): boolean {
  try {
    return doc.createElement("canvas").getContext("webgl2") != null;
  } catch {
    return false;
  }
}

export interface Timers {
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(id: unknown): void;
}
const realTimers: Timers = {
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (id) => clearTimeout(id as never),
};

/** Fire `onFail` when a lost context is not restored within `ms`. Returns a stop function. */
export function watchContext(
  canvas: Pick<HTMLCanvasElement, "addEventListener" | "removeEventListener">,
  onFail: () => void,
  timers: Timers = realTimers,
  ms = CONTEXT_RESTORE_MS,
): () => void {
  let timer: unknown;
  const lost = (e: Event) => {
    e.preventDefault?.(); // lets the browser try to restore the context
    if (timer !== undefined) return;
    timer = timers.setTimeout(() => {
      timer = undefined;
      onFail();
    }, ms);
  };
  const restored = () => {
    if (timer !== undefined) timers.clearTimeout(timer);
    timer = undefined;
  };
  canvas.addEventListener("webglcontextlost", lost);
  canvas.addEventListener("webglcontextrestored", restored);
  return () => {
    restored();
    canvas.removeEventListener("webglcontextlost", lost);
    canvas.removeEventListener("webglcontextrestored", restored);
  };
}

export interface FpsMonitor {
  /** Call once per rendered frame with a millisecond clock. */
  frame(nowMs: number): void;
  /** Forget history, for example after the tab was hidden. */
  reset(): void;
}

/** Calls `onLow` once when the frame rate stays under `minFps` for `windowMs`. Samples every ~500 ms. */
export function createFpsMonitor(onLow: () => void, minFps = MIN_FPS, windowMs = LOW_FPS_WINDOW_MS): FpsMonitor {
  let sampleStart: number | undefined;
  let frames = 0;
  let lowSince: number | undefined;
  let fired = false;
  return {
    frame(now) {
      if (fired) return;
      if (sampleStart === undefined) {
        sampleStart = now;
        frames = 0;
        return;
      }
      frames++;
      const span = now - sampleStart;
      if (span < 500) return;
      const fps = (frames * 1000) / span;
      sampleStart = now;
      frames = 0;
      if (fps >= minFps) {
        lowSince = undefined;
        return;
      }
      lowSince ??= now - span;
      if (now - lowSince >= windowMs) {
        fired = true;
        onLow();
      }
    },
    reset() {
      sampleStart = undefined;
      frames = 0;
      lowSince = undefined;
    },
  };
}

export type SceneModule = typeof import("./scene");

/** WebGL check first, then a dynamic import so the flat view never downloads three (Req 11.12). */
export async function loadScene(
  importer: () => Promise<SceneModule> = () => import("./scene"),
  webgl: () => boolean = hasWebGL,
): Promise<{ ok: true; scene: SceneModule } | { ok: false; reason: FallbackReason }> {
  if (!webgl()) return { ok: false, reason: "no-webgl" };
  try {
    return { ok: true, scene: await importer() };
  } catch {
    return { ok: false, reason: "scene-error" };
  }
}
