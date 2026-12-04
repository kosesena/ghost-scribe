// Proves: 9.16 to 9.23 (panels on CSS3D objects, bubbles, warning, note sheet, lobby and Begin, control bar,
// fallback wiring, reduced motion). The real panels3d runs in jsdom; only the WebGL renderer is faked.
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { CSS3DObject } from "three/examples/jsm/renderers/CSS3DRenderer.js";
import type { Turn, Visit, Warning } from "../shared/schema";
import type { SceneModule, loadScene } from "../client/room/capability";
import { demoVisitAt, type DemoState } from "../client/room/demoVisit";
import { NOTE_SHEET } from "../client/room/layout";
import { SHEET_REST, createPanels3D } from "../client/room/panels3d";
import { buildRoom } from "../client/room/props";
import type { RoomScene, SceneOptions } from "../client/room/scene";
import { SHOTS, moveDone, startMove } from "../client/room/shots";
import { ROOM_CSS } from "../client/room/slots";
import { VIEW_KEY, ViewHost } from "../client/room/ViewHost";
import { roomViewModel, type RoomViewModel, type ShotName } from "../client/room/viewModel";

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const modelAt = (s: DemoState) => {
  const d = demoVisitAt(s);
  return roomViewModel({ visit: d.visit, warnings: d.warnings, ...(d.partial ? { partial: d.partial } : {}) });
};

function css3dFor(scene: THREE.Scene, el: HTMLElement): CSS3DObject {
  let found: CSS3DObject | undefined;
  scene.traverse((o) => {
    if (o instanceof CSS3DObject && (o.element === el || o.element.contains(el))) found ??= o;
  });
  if (!found) throw new Error("no CSS3D object for element");
  return found;
}

describe("panels3d (9.16 to 9.19, 9.23)", () => {
  const setup = () => {
    const css = new THREE.Scene();
    const gl = new THREE.Scene();
    const { anchors } = buildRoom();
    return { css, gl, p: createPanels3D(css, gl, anchors) };
  };
  const bubbles = (css: THREE.Scene) => {
    const out: HTMLElement[] = [];
    css.traverse((o) => o instanceof CSS3DObject && o.element.classList.contains("room-bubble") && out.push(o.element));
    return out;
  };

  it("wraps every panel container in a CSS3D object, in reading order", () => {
    const { css, p } = setup();
    const order = ["lobby", "transcript", "chart", "record", "warning", "note"] as const;
    const objs = order.map((n) => css3dFor(css, p.slots[n]));
    const index = objs.map((o) => css.children.indexOf(o));
    expect(index).toEqual([...index].sort((a, b) => a - b)); // CSS3DRenderer appends in this order
    // Transcript and chart share the wall screen, transcript first.
    expect(objs[1]).toBe(objs[2]);
    expect(p.slots.transcript.compareDocumentPosition(p.slots.chart) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("shows the bubbles with the partial and last final turn, hidden from assistive tech", () => {
    const { css, p } = setup();
    p.setModel(modelAt("listening"), false);
    const [doctor, patient] = bubbles(css);
    expect(doctor!.getAttribute("aria-hidden")).toBe("true");
    expect(patient!.getAttribute("aria-hidden")).toBe("true");
    expect(doctor!.textContent).toMatch(/134 over 82/);
    expect(patient!.textContent).toMatch(/just the knee/);
    expect(patient!.dataset.partial).toBe("true");
    expect(p.slots.warning.classList.contains("room-hidden")).toBe(false);
    p.setModel(modelAt("ended"), false);
    expect(doctor!.classList.contains("room-hidden")).toBe(true);
  });

  it("billboards the warning and bubbles to the camera", () => {
    const { css, p } = setup();
    p.setModel(modelAt("listening"), false);
    const cam = new THREE.PerspectiveCamera();
    cam.position.set(0, 4, 4);
    cam.lookAt(0, 1.5, -1);
    p.tick(1, cam);
    expect(css3dFor(css, p.slots.warning).quaternion.angleTo(cam.quaternion)).toBeCloseTo(0);
    expect(css3dFor(css, p.slots.record).quaternion.angleTo(cam.quaternion)).toBeGreaterThan(0.01); // the wall screen stays flat
  });

  it("raises the note sheet from the desk on ended and only on the note shot", () => {
    const { css, gl, p } = setup();
    p.setShot("note", false);
    p.setModel(modelAt("ended"), false);
    const sheet = css3dFor(css, p.slots.note);
    expect(p.slots.note.classList.contains("room-hidden")).toBe(false);
    expect(sheet.position.distanceTo(SHEET_REST)).toBeGreaterThan(0.5); // still on the desk
    const cam = new THREE.PerspectiveCamera();
    for (let t = 0; t <= 1.2; t += 0.05) p.tick(t, cam);
    expect(sheet.position.distanceTo(SHEET_REST)).toBeCloseTo(0);
    expect(sheet.position.z).toBeCloseTo(NOTE_SHEET.center.z);
    expect(gl.children.some((o) => o instanceof THREE.Mesh && o.visible)).toBe(true); // the white sheet box
    // Focus on a live panel takes the camera away: the sheet settles on the desk but stays reachable.
    p.setShot("live", false);
    for (let t = 1.2; t <= 2.4; t += 0.05) p.tick(t, cam);
    expect(sheet.position.distanceTo(SHEET_REST)).toBeGreaterThan(0.5);
    expect(p.slots.note.classList.contains("room-hidden")).toBe(false);
  });

  it("reduced motion: the sheet appears at rest at once and animations are marked off", () => {
    const { css, p } = setup();
    p.setShot("note", true);
    p.setModel(modelAt("ended"), true);
    expect(css3dFor(css, p.slots.note).position.distanceTo(SHEET_REST)).toBeCloseTo(0);
    for (const el of [p.slots.note, p.slots.warning, ...bubbles(css)]) {
      const box = el.classList.contains("room-panel") || el.classList.contains("room-bubble") ? el : el.parentElement!;
      expect(box.dataset.motion).toBe("off");
    }
    p.setModel(modelAt("idle"), true);
    expect(p.slots.note.classList.contains("room-hidden")).toBe(true); // gone at once
    expect(ROOM_CSS).toMatch(/prefers-reduced-motion: reduce[\s\S]*transition:none/);
  });
});

/** A scene module that runs the real panels3d but no WebGL. */
function fakeScene(opts: { throws?: boolean; slowFrames?: boolean; portrait?: "fail" } = {}) {
  const log = { views: [] as { view: string; reduced: boolean }[], shots: [] as { shot: ShotName; reduced: boolean; state?: Visit["state"] }[], models: [] as RoomViewModel[], starts: 0, canvas: undefined as HTMLCanvasElement | undefined, frame: undefined as ((t: number) => void) | undefined };
  const start = (host: HTMLElement, o: SceneOptions): RoomScene => {
    if (opts.throws) throw new Error("boom");
    log.starts++;
    const css = new THREE.Scene();
    const gl = new THREE.Scene();
    const { anchors } = buildRoom();
    const p = createPanels3D(css, gl, anchors);
    // What CSS3DRenderer does on its first render: append each object's element in scene order.
    css.traverse((obj) => obj instanceof CSS3DObject && host.appendChild(obj.element));
    const canvas = document.createElement("canvas");
    host.appendChild(canvas);
    log.canvas = canvas;
    if (o.onFrame) log.frame = o.onFrame;
    log.shots.push({ shot: o.shot, reduced: o.reducedMotion });
    p.setShot(o.shot, o.reducedMotion);
    return {
      setShot: (shot, reduced) => {
        log.shots.push({ shot, reduced, ...(log.models.length ? { state: lastState(log.models.at(-1)!) } : {}) });
        p.setShot(shot, reduced);
      },
      setModel: (m, reduced) => {
        log.models.push(m);
        p.setModel(m, reduced);
      },
      setView: (view, reduced) => {
        log.views.push({ view, reduced });
      },
      portrait: (id) => (opts.portrait === "fail" ? undefined : `data:image/png;base64,${id}`),
      slots: p.slots,
      css3d: { scene: css, element: host },
      anchors,
      canvas,
      lookAtPatients: () => {},
      startTour: () => {},
      dispose: () => p.dispose(),
    };
  };
  const load: typeof loadScene = async () => ({ ok: true, scene: { start } as unknown as SceneModule });
  return { log, load };
}
const lastState = (m: RoomViewModel): Visit["state"] => (m.shot === "lobby" ? "idle" : m.shot === "live" ? "listening" : "ended");

/** Stand-in for the store above ViewHost: owns the visit, counts its own mounts. */
function Harness({ load, start = "idle", mounts }: { load: typeof loadScene; start?: DemoState; mounts?: { n: number } }) {
  const [state, setState] = useState<DemoState>(start);
  const [extra, setExtra] = useState<Turn[]>([]);
  const [acked, setAcked] = useState<Record<string, string>>({});
  const counted = useRef(false);
  useEffect(() => {
    if (mounts && !counted.current) {
      counted.current = true;
      mounts.n++;
    }
  }, [mounts]);
  const d = demoVisitAt(state);
  const visit: Visit = { ...d.visit, turns: [...d.visit.turns, ...extra] };
  const warnings: Warning[] = d.warnings.map((w) => (acked[w.id] ? { ...w, acknowledgedAt: acked[w.id] } : w));
  return (
    <>
      <button type="button" onClick={() => setExtra((t) => [...t, { ...d.visit.turns[0]!, id: `x${t.length}`, order: 100 + t.length, text: `Added turn ${t.length}` }])}>
        add turn
      </button>
      <ViewHost
        visit={visit}
        warnings={warnings}
        load={load}
        onBegin={() => setState("listening")}
        onEnd={() => setState("ended")}
        onSwap={() => undefined}
        onLobby={() => setState("idle")}
        onAcknowledge={(id) => setAcked((a) => ({ ...a, [id]: "2025-01-01T00:00:00Z" }))}
        onSign={() => setState("signed")}
      />
    </>
  );
}

describe("room view wiring (9.16 to 9.22)", () => {
  it("portals the panels onto the 3D screens; no side column; DOM order is bar, transcript, chart, record, warning", async () => {
    const f = fakeScene();
    const { container } = render(<Harness load={f.load} start="listening" />);
    await waitFor(() => expect(screen.getByRole("region", { name: "Transcript" })).toBeTruthy());
    expect(container.querySelector("aside")).toBeNull();
    const seq = [
      screen.getByRole("button", { name: "End visit" }),
      screen.getByRole("region", { name: "Transcript" }),
      screen.getByRole("region", { name: "Chart" }),
      screen.getByRole("region", { name: "Patient record" }),
      screen.getByRole("region", { name: "Patient profile" }),
      screen.getByRole("alert", { name: "Medication warnings" }),
    ];
    for (let i = 1; i < seq.length; i++) expect(seq[i - 1]!.compareDocumentPosition(seq[i]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole("region", { name: "Transcript" }).closest(".room-wall")).toBeTruthy();
    // One wall screen holds all three, and the card follows the record in DOM order (tab order, 11.21, 11.22).
    for (const name of ["Patient record", "Patient profile"]) expect(screen.getByRole("region", { name }).closest(".room-wall")).toBeTruthy();
    expect(container.querySelectorAll(".room-second")).toHaveLength(0);
  });

  it("profile card: portrait from the scene with alt text naming the patient; text only when it fails; gone when idle", async () => {
    const f = fakeScene();
    const { unmount } = render(<Harness load={f.load} start="listening" />);
    const img = (await screen.findByRole("img", { name: "Portrait of Maria Lindqvist" })) as HTMLImageElement;
    expect(img.src).toMatch(/^data:image\/png/);
    expect(screen.getByRole("region", { name: "Patient profile" }).textContent).toMatch(/warfarin 5 mg daily/);
    fireEvent.click(screen.getByRole("button", { name: "End visit" }));
    fireEvent.click(screen.getByRole("button", { name: "Back to lobby" }));
    expect(screen.queryByRole("region", { name: "Patient profile" })).toBeNull();
    unmount();
    const bad = fakeScene({ portrait: "fail" });
    render(<Harness load={bad.load} start="listening" />);
    const card = await screen.findByRole("region", { name: "Patient profile" });
    expect(screen.queryByRole("img")).toBeNull();
    expect(card.textContent).toMatch(/Maria Lindqvist/);
    expect(card.textContent).toMatch(/penicillin \(rash\)/);
  });

  it("view buttons ask the scene for each view and changing the view changes no visit data", async () => {
    const f = fakeScene();
    const { container } = render(<Harness load={f.load} start="listening" />);
    await screen.findByRole("region", { name: "Transcript" });
    const group = screen.getByRole("group", { name: "Camera view" });
    const names = Array.from(group.querySelectorAll("button")).map((b) => b.textContent);
    expect(names).toEqual(["Live", "Doctor's view", "From the door", "Exam corner"]);
    const before = container.querySelector(".room-wall")!.textContent;
    const modelsBefore = f.log.models.length;
    for (const [name, view] of [["Doctor's view", "doctor"], ["From the door", "door"], ["Exam corner", "corner"], ["Live", "live"], ["Live", "live"]] as const) {
      fireEvent.click(screen.getByRole("button", { name }));
      expect(f.log.views.at(-1)!.view).toBe(view);
    }
    expect(f.log.views).toHaveLength(5); // a second click on Live is asked again
    expect(container.querySelector(".room-wall")!.textContent).toBe(before);
    expect(screen.getByRole("alert", { name: "Medication warnings" })).toBeTruthy();
    expect((screen.getByRole("button", { name: "End visit" }) as HTMLButtonElement).disabled).toBe(false);
    expect(f.log.models.length).toBe(modelsBefore); // no model update came from looking around
  });

  it("a panel stops pointer-down so drag-to-orbit on the host does not start from text or buttons", async () => {
    const f = fakeScene();
    render(<Harness load={f.load} start="listening" />);
    const region = await screen.findByRole("region", { name: "Transcript" });
    let seen = 0;
    document.body.addEventListener("pointerdown", () => seen++);
    fireEvent.pointerDown(region);
    expect(seen).toBe(0);
  });

  it("warning: one alert, acknowledge by keyboard and pointer, alert text unchanged by acknowledging", async () => {
    const f = fakeScene();
    render(<Harness load={f.load} start="listening" />);
    const ack = await screen.findByRole("button", { name: /Acknowledge ibuprofen \+ warfarin/ });
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    const before = screen.getByRole("alert").textContent;
    ack.focus();
    expect(document.activeElement).toBe(ack); // reachable by keyboard: a real button in the DOM
    fireEvent.click(ack);
    expect(screen.getByText(/Acknowledged: ibuprofen \+ warfarin/)).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toBe(before);
  });

  it("focus in a panel moves the camera to its shot; Sign lives on the note sheet", async () => {
    const f = fakeScene();
    render(<Harness load={f.load} start="ended" />);
    const sign = await screen.findByRole("button", { name: "Sign note" });
    expect(sign.closest(".room-note")).toBeTruthy();
    fireEvent.focus(screen.getByRole("button", { name: /Acknowledge/ }));
    expect(f.log.shots.at(-1)!.shot).toBe("live");
    fireEvent.focus(sign);
    expect(f.log.shots.at(-1)!.shot).toBe("note");
    fireEvent.click(sign);
    expect(screen.getByRole("button", { name: "Signed" })).toBeTruthy();
  });

  it("lobby: Begin starts the visit at once, before the camera move to the live shot ends", async () => {
    const f = fakeScene();
    render(<Harness load={f.load} start="idle" />);
    // Kiro's greeting shows only inside (Sena, 24 Nov): the garden view has none until "Enter the clinic".
    await screen.findByRole("button", { name: "Enter the clinic" });
    expect(screen.queryByRole("button", { name: "Begin visit" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Enter the clinic" }));
    // Inside, reception is either Kiro's dialogue (with check-in) or the greeting panel (without).
    const greet = await screen.findByText((_, el) => !!el && (el.matches(".kiro-dialogue") || el.matches(".room-lobby-overlay")));
    expect(greet).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Begin" }));
    // The visit is listening right after the click: End is enabled, the transcript shows turns.
    expect((screen.getByRole("button", { name: "End visit" }) as HTMLButtonElement).disabled).toBe(false);
    expect(screen.getByText(/What brings you in today/)).toBeTruthy();
    const req = f.log.shots.at(-1)!;
    expect(req).toMatchObject({ shot: "live", state: "listening" }); // the model was already live when the move began
    const move = startMove(SHOTS.lobby, "live", 0, false);
    expect(moveDone(move, 0.01)).toBe(false); // the camera is still travelling
    // Back to the lobby after the visit.
    fireEvent.click(screen.getByRole("button", { name: "End visit" }));
    fireEvent.click(screen.getByRole("button", { name: "Back to lobby" }));
    expect(f.log.shots.at(-1)!.shot).toBe("lobby");
  });

  it("control bar is the same in the room and the flat view", async () => {
    const f = fakeScene();
    render(<Harness load={f.load} start="listening" />);
    const check = () => {
      // Only the controls that act now: a live visit can be ended or have its speakers swapped.
      for (const name of ["End visit", "Swap speakers"]) expect(screen.getByRole("button", { name })).toBeTruthy();
      expect(screen.getByText("Demo")).toBeTruthy();
      expect(screen.getByText(/Synthetic data only/)).toBeTruthy();
      expect(screen.getByText(/Connection:/)).toBeTruthy();
    };
    await screen.findByRole("region", { name: "Transcript" });
    check();
    fireEvent.click(screen.getByRole("button", { name: "Switch to flat view" }));
    check();
    expect(localStorage.getItem(VIEW_KEY)).toBe("flat");
  });
});

describe("fallback wiring (9.22)", () => {
  it("scene error switches to flat with a one-line reason", async () => {
    const f = fakeScene({ throws: true });
    const { container } = render(<Harness load={f.load} start="listening" />);
    await waitFor(() => expect(container.querySelector("[data-view=flat]")).toBeTruthy());
    expect(screen.getByRole("status").textContent).toMatch(/failed to start/);
  });

  it("lost context with no restore in 3 s switches to flat", async () => {
    const f = fakeScene();
    const { container } = render(<Harness load={f.load} start="listening" />);
    await screen.findByRole("region", { name: "Transcript" });
    vi.useFakeTimers();
    act(() => void f.log.canvas!.dispatchEvent(new Event("webglcontextlost", { cancelable: true })));
    act(() => void vi.advanceTimersByTime(2900));
    expect(container.querySelector("[data-view=room]")).toBeTruthy();
    act(() => void vi.advanceTimersByTime(200));
    expect(container.querySelector("[data-view=flat]")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toMatch(/lost its graphics context/);
  });

  it("low frame rate offers the flat view without forcing it", async () => {
    const f = fakeScene();
    const { container } = render(<Harness load={f.load} start="listening" />);
    await screen.findByRole("region", { name: "Transcript" });
    act(() => {
      for (let t = 0; t <= 6000; t += 100) f.log.frame!(t); // 10 fps for 6 s
    });
    expect(screen.getByRole("status").textContent).toMatch(/running slowly/);
    expect(container.querySelector("[data-view=room]")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Use flat view" }));
    expect(container.querySelector("[data-view=flat]")).toBeTruthy();
  });

  it("switching views mid-visit keeps state, transcript, chart and warnings and drops no turn", async () => {
    const f = fakeScene();
    const mounts = { n: 0 };
    const { container } = render(<Harness load={f.load} start="listening" mounts={mounts} />);
    await screen.findByRole("region", { name: "Transcript" });
    fireEvent.click(screen.getByRole("button", { name: "add turn" }));
    fireEvent.click(screen.getByRole("button", { name: "Switch to flat view" }));
    fireEvent.click(screen.getByRole("button", { name: "add turn" }));
    expect(container.querySelector("[data-view=flat]")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Switch to room view" }));
    fireEvent.click(screen.getByRole("button", { name: "add turn" }));
    await waitFor(() => expect(f.log.starts).toBe(2));
    const transcript = await screen.findByRole("region", { name: "Transcript" });
    await within(transcript).findByText(/Added turn 2/);
    for (const t of ["Added turn 0", "Added turn 1", "Added turn 2", "What brings you in today"]) expect(within(transcript).getByText(new RegExp(t))).toBeTruthy();
    expect(screen.getByText(/Right knee pain/)).toBeTruthy();
    expect(screen.getByRole("alert", { name: "Medication warnings" })).toBeTruthy();
    expect((screen.getByRole("button", { name: "End visit" }) as HTMLButtonElement).disabled).toBe(false); // still listening
    expect(mounts.n).toBe(1); // the state owner above ViewHost never remounted
  });
});

describe("reduced motion (9.23)", () => {
  it("passes reduced motion to the scene: camera cuts", async () => {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("reduce"), media: q, addEventListener() {}, removeEventListener() {} }));
    const f = fakeScene();
    render(<Harness load={f.load} start="idle" />);
    fireEvent.click(await screen.findByRole("button", { name: "Enter the clinic" }));
    await screen.findByRole("button", { name: "Begin visit" });
    fireEvent.click(screen.getByRole("button", { name: "Begin" }));
    expect(f.log.shots.every((s) => s.reduced)).toBe(true);
    expect(startMove(SHOTS.lobby, "live", 0, true).durationSec).toBe(0);
  });
});
