// Panels on the 3D screens (design 12.1, 12.3, 12.4; Req 11.2, 11.3, 11.7, 11.9, 11.15).
// Each panel is a container div on a CSS3DObject; React portals the component into it (RoomView).
// DOM order follows the order the objects are added: lobby, transcript, chart, record, warning, note, bubbles.
import * as THREE from "three";
import { CSS3DObject } from "three/examples/jsm/renderers/CSS3DRenderer.js";
import type { RoomAnchors } from "./props";
import { LIVE, LOBBY_SIGN, NOTE_SHEET, worldPerPx, type PanelPlacement } from "./layout";
import type { PanelSlots } from "./slots";
import type { RoomViewModel, ShotName } from "./viewModel";

export interface Panels3D {
  readonly slots: PanelSlots;
  /** Apply the view model: bubbles, warning, lobby and note visibility. */
  setModel(model: RoomViewModel, reducedMotion: boolean): void;
  /** The shot the camera is moving to; the note sheet is only fully raised on the note shot. */
  setShot(shot: ShotName, reducedMotion: boolean): void;
  /** Per frame: billboard the bubbles and warning to the camera and advance the note sheet. */
  tick(nowSec: number, camera: THREE.Camera): void;
  /** The patient has sat down: the record column projects onto the wall screen (Sena). */
  setSeated(seated: boolean): void;
  dispose(): void;
}

/** Seconds for the note sheet to rise from the desk. */
export const SHEET_RISE_SECONDS = 0.9;
/** Sheet progress while the note is raised but the camera is on another shot. */
const PARKED = 0.15;
/** How far the floating warning moves back (metres, -z) while the note sheet is up. */
const WARNING_BEHIND = -1.4;

/** Where the raised note sheet rests, in front of the note shot camera. */
export const SHEET_REST = new THREE.Vector3(NOTE_SHEET.center.x, NOTE_SHEET.center.y, NOTE_SHEET.center.z);

type Sized = Pick<PanelPlacement, "px" | "world" | "tilt">;
const v3 = (p: { x: number; y: number; z: number }) => new THREE.Vector3(p.x, p.y, p.z);

function box(className: string, size: Sized): HTMLDivElement {
  const el = document.createElement("div");
  el.className = className;
  el.style.width = `${size.px.w}px`;
  el.style.height = `${size.px.h}px`;
  return el;
}

function place(parent: THREE.Object3D, el: HTMLElement, size: Sized, at: THREE.Vector3): CSS3DObject {
  const obj = new CSS3DObject(el);
  obj.position.copy(at);
  obj.scale.setScalar(worldPerPx(size));
  obj.rotation.x = size.tilt;
  obj.rotation.y = (size as { yaw?: number }).yaw ?? 0;
  parent.add(obj);
  return obj;
}

const setHidden = (el: HTMLElement, hidden: boolean) => el.classList.toggle("room-hidden", hidden);

export function createPanels3D(cssScene: THREE.Scene, gl: THREE.Scene, anchors: RoomAnchors): Panels3D {
  const { wall: WALL, warning: WARN } = LIVE;
  const lobbyAt = v3(LOBBY_SIGN.center);

  // Lobby panel: demo picker and Begin.
  const lobbyEl = box("room-panel room-lobby", LOBBY_SIGN);
  place(cssScene, lobbyEl, LOBBY_SIGN, lobbyAt);

  // Wall screen, flush on the back wall: transcript, chart, then the record column. The profile card
  // follows the record in DOM order (tab order: record, card, warning) and is drawn above it by CSS.
  const wallEl = box("room-panel room-wall", WALL);
  const transcript = document.createElement("div");
  const chart = document.createElement("div");
  const recordCol = document.createElement("div");
  const record = document.createElement("div");
  const profile = document.createElement("div");
  recordCol.append(record, profile);
  wallEl.append(transcript, chart, recordCol);
  place(cssScene, wallEl, WALL, v3(WALL.center));
  // Everything fits on the wall screen (Sena: "everything should fit on the screen at the back"): a column
  // whose content is taller than the screen is zoomed down to fit (never below 55 %), re-measured whenever
  // its content changes.
  const fit = () => {
    for (const col of [chart, recordCol]) {
      col.style.zoom = "1";
      const room = col.clientHeight, need = col.scrollHeight;
      if (need > room + 1 && room > 0) col.style.zoom = String(Math.max(0.45, room / need));
    }
    // No scrolling anywhere (Sena, 4 Dec: "I don't want any screen you have to scroll"): the note sheet and the
    // warning card zoom their content down until it fits the box, like the wall columns.
    for (const boxEl of [note, warning]) {
      const inner = boxEl.firstElementChild as HTMLElement | null;
      if (!inner) continue;
      inner.style.zoom = "1";
      const room = boxEl.clientHeight, need = boxEl.scrollHeight;
      if (need > room + 1 && room > 0) inner.style.zoom = String(Math.max(0.45, (room / need) * 0.98));
    }
  };
  let fitQueued = false;
  const queueFit = () => {
    if (fitQueued) return;
    fitQueued = true;
    requestAnimationFrame(() => { fitQueued = false; fit(); });
  };
  const fitWatch = typeof MutationObserver === "undefined" ? undefined : new MutationObserver(queueFit);
  

  const camPos = new THREE.Vector3(), camDir = new THREE.Vector3(), cardPos = new THREE.Vector3();
  // Floating warning above the desk (billboard).
  const warning = box("room-panel room-warning", WARN);
  const warningObj = place(cssScene, warning, WARN, v3(WARN.center));
  const warningZ = { z: WARN.center.z };

  // Note sheet: a thin white box in the scene and the editor panel in front of it.
  const note = box("room-panel room-note", NOTE_SHEET);
  const sheetObj = place(cssScene, note, NOTE_SHEET, anchors.desk);
  for (const el of [wallEl, note, warning]) fitWatch?.observe(el, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["class"] });
  const sheetGeo = new THREE.BoxGeometry(NOTE_SHEET.world.w + 0.1, NOTE_SHEET.world.h + 0.1, 0.02);
  const sheetMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const sheetBox = new THREE.Mesh(sheetGeo, sheetMat);
  sheetBox.position.copy(anchors.desk);
  gl.add(sheetBox);

  // Speech bubbles (aria-hidden: the transcript holds the same text).
  const bubble = (who: "doctor" | "patient") => {
    const spot = who === "doctor" ? LIVE.bubbleDoctor : LIVE.bubblePatient;
    const el = box("room-bubble", spot);
    el.dataset.who = who;
    el.setAttribute("aria-hidden", "true");
    const obj = place(cssScene, el, spot, v3(spot.center));
    return { el, obj };
  };
  const doctorBubble = bubble("doctor");
  const patientBubble = bubble("patient");

  // Orbit and zoom listen on the scene host; a panel keeps its own pointer and wheel input, so text
  // selection, scrolling and buttons work (design 12.1).
  for (const el of [lobbyEl, wallEl, warning, note]) {
    for (const type of ["pointerdown", "wheel"] as const) el.addEventListener(type, (e) => e.stopPropagation());
  }

  for (const el of [lobbyEl, wallEl, warning, note, doctorBubble.el, patientBubble.el]) {
    el.dataset.motion = "on";
  }

  const slots: PanelSlots = { lobby: lobbyEl, transcript, chart, record, profile, warning, note };

  let reduced = false;
  let raised = false; // the visit is ended or signed
  let onNoteShot = false;
  let target = 0; // 0 down on the desk, PARKED lying small on the desk, 1 raised in front of the note shot
  let progress = 0;
  let lastSec: number | undefined;
  setHidden(note, true);
  sheetBox.visible = false;
  setHidden(warning, true);
  setHidden(doctorBubble.el, true);
  setHidden(patientBubble.el, true);

  const retarget = () => {
    // While another shot has the camera (keyboard focus on a live panel), the sheet stays on the desk,
    // small but present, so Tab can still reach it and bring the camera back.
    target = raised ? (onNoteShot ? 1 : PARKED) : 0;
    if (reduced) progress = target; // no rise: the sheet appears and disappears at once
    applySheet();
  };

  const applySheet = () => {
    // Rise from the desk to the resting pose in front of the note shot.
    const k = progress;
    const e = k * k * (3 - 2 * k);
    sheetObj.position.lerpVectors(anchors.desk, SHEET_REST, e);
    sheetBox.position.copy(sheetObj.position).z -= 0.02;
    const s = worldPerPx(NOTE_SHEET) * (0.75 + 0.25 * e);
    sheetObj.scale.setScalar(s);
    sheetBox.scale.setScalar(0.75 + 0.25 * e);
    // The warning sits well behind the raised sheet, so the sheet always hides it and never the reverse.
    warningObj.position.z = warningZ.z + WARNING_BEHIND * (raised ? e : 0);
    const shown = raised || progress > 0;
    setHidden(note, !shown);
    sheetBox.visible = shown;
  };

  return {
    slots,
    setModel(model, reducedMotion) {
      reduced = reducedMotion;
      for (const el of [lobbyEl, wallEl, warning, note, doctorBubble.el, patientBubble.el]) {
        el.dataset.motion = reducedMotion ? "off" : "on";
      }
      setHidden(lobbyEl, true); // the greeting is a 2D overlay in RoomView now
      setHidden(warning, !model.warningVisible);
      for (const [who, b] of [["doctor", doctorBubble], ["patient", patientBubble]] as const) {
        const t = model.bubbles[who];
        setHidden(b.el, !t);
        if (t) {
          b.el.textContent = t.text;
          b.el.dataset.partial = String(t.partial);
        }
      }
      raised = model.noteRaised;
      retarget();
    },
    setShot(shot, reducedMotion) {
      reduced = reducedMotion;
      onNoteShot = shot === "note";
      retarget();
    },
    tick(nowSec, camera) {
      const dt = lastSec === undefined ? 0 : Math.min(0.25, nowSec - lastSec);
      lastSec = nowSec;
      for (const o of [warningObj, doctorBubble.obj, patientBubble.obj]) o.quaternion.copy(camera.quaternion);
      // Floating cards only from the visit's own view (Sena, 26 Nov: "not like this while turning"): when the
      // camera orbits close or looks away, the warning and the bubbles fade out instead of filling the screen
      // edge to edge; they come back as the camera returns. The wall screen and the note stay as they are.
      camera.getWorldPosition(camPos);
      camera.getWorldDirection(camDir);
      for (const [o, el] of [[warningObj, warning], [doctorBubble.obj, doctorBubble.el], [patientBubble.obj, patientBubble.el]] as const) {
        // The CSS scene is scaled to CSS pixels (CSS_SCALE); back to metres before comparing with the camera,
        // or every card reads as "looked away from" and stays invisible (found 4 Dec: the warning never showed).
        o.getWorldPosition(cardPos).divideScalar(cssScene.scale.x || 1);
        const to = cardPos.sub(camPos);
        const d = to.length();
        const facing = d > 0 ? to.dot(camDir) / d : 1;
        const show = d > (o === warningObj ? 2.6 : 2.2) && facing > 0.8; // every named view keeps them (checked per shot)
        if ((el.dataset.away === "1") === show) {
          el.dataset.away = show ? "0" : "1";
          el.style.opacity = show ? "" : "0";
          el.style.pointerEvents = show ? "" : "none";
        }
      }
      if (progress !== target) {
        const step = dt / SHEET_RISE_SECONDS;
        progress = target > progress ? Math.min(target, progress + step) : Math.max(target, progress - step);
        applySheet();
      }
    },
    setSeated(seated: boolean) {
      if (wallEl.classList.contains("is-seated") === seated) return;
      wallEl.classList.toggle("is-seated", seated);
      queueFit();
    },
    dispose() {
      fitWatch?.disconnect();
      for (const o of [warningObj, sheetObj, doctorBubble.obj, patientBubble.obj]) o.removeFromParent();
      cssScene.clear();
      gl.remove(sheetBox);
      sheetGeo.dispose();
      sheetMat.dispose();
      for (const el of [lobbyEl, wallEl, warning, note, doctorBubble.el, patientBubble.el]) el.remove();
    },
  };
}
