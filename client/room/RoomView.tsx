// Room view (design 12). Mounts the 3D scene after a WebGL check; never imports three statically.
// PLACEHOLDER PART: until task 9.16 the panels are not on the 3D screens. They are shown in a
// temporary side column so nothing is hidden. 9.16 moves them into the scene and removes the column.
import { useEffect, useRef } from "react";
import { PanelSet, type PanelData } from "../panels/placeholders";
import { createFpsMonitor, loadScene, watchContext, type FallbackReason } from "./capability";
import type { RoomScene } from "./scene";
import type { RoomViewModel } from "./viewModel";

export interface RoomViewProps extends PanelData {
  model: RoomViewModel;
  onFallback: (reason: FallbackReason) => void;
}

export const prefersReducedMotion = (): boolean =>
  typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function RoomView({ model, onFallback, visit, warnings }: RoomViewProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<RoomScene | null>(null);
  const shotRef = useRef(model.shot);
  shotRef.current = model.shot;
  const fallbackRef = useRef(onFallback);
  fallbackRef.current = onFallback;

  useEffect(() => {
    let cancelled = false;
    let stopContext: (() => void) | undefined;
    void (async () => {
      const loaded = await loadScene();
      if (cancelled) return;
      if (!loaded.ok) return fallbackRef.current(loaded.reason);
      try {
        const fps = createFpsMonitor(() => fallbackRef.current("low-fps"));
        const scene = loaded.scene.start(hostRef.current!, {
          shot: shotRef.current,
          reducedMotion: prefersReducedMotion(),
          onFrame: (t) => fps.frame(t),
          onPause: () => fps.reset(),
        });
        sceneRef.current = scene;
        stopContext = watchContext(scene.canvas, () => fallbackRef.current("context-lost"));
      } catch {
        fallbackRef.current("scene-error");
      }
    })();
    return () => {
      cancelled = true;
      stopContext?.();
      sceneRef.current?.dispose();
      sceneRef.current = null;
    };
  }, []);

  useEffect(() => {
    sceneRef.current?.setShot(model.shot, prefersReducedMotion());
  }, [model.shot]);

  return (
    <div className="room-view" data-view="room" style={{ position: "relative", display: "flex", height: "calc(100vh - 120px)", minHeight: 400 }}>
      <div ref={hostRef} style={{ position: "relative", flex: 1, overflow: "hidden" }} />
      <aside aria-label="Panels (temporary placement)" style={{ width: 340, overflow: "auto", padding: 8 }}>
        <p>Placeholder: panels move onto the 3D screens in task 9.16.</p>
        <PanelSet visit={visit} warnings={warnings} />
      </aside>
    </div>
  );
}
