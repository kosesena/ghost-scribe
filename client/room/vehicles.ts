// Glass for the parked ambulance (Claude Code, Sena 26 Nov: "the ambulance has no windows, it could be more
// realistic"). The villa's ambulance body is one white mesh; its windows are drawn here so the villa model
// keeps its draw-call budget. Measured in villa.blend: hood Blender y -7.95 to -7.3 (top 1.3 m), cab y -7.3
// to -5.5 (roof 2.05 m), box y -5.5 to -1.86 (roof 2.75 m); sides at x -14.56 and -12.44.
import * as THREE from "three";
import { VILLA_Z } from "./shots";

const X0 = -14.56, X1 = -12.44, MID = (X0 + X1) / 2;

export function buildAmbulanceGlass(): THREE.Group {
  const g = new THREE.Group();
  g.name = "ambulance-glass";
  const tinted = new THREE.MeshStandardMaterial({ color: 0x24323d, roughness: 0.12, metalness: 0.5, side: THREE.DoubleSide });
  const frosted = new THREE.MeshStandardMaterial({ color: 0xd5dee3, roughness: 0.6, side: THREE.DoubleSide });
  const trim = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.5 });
  /** A pane on a side (facing ±x) spanning Blender y a..b and heights lo..hi, with a thin dark frame. */
  const side = (x: number, out: number, a: number, b: number, lo: number, hi: number, m: THREE.Material) => {
    const w = Math.abs(b - a), h = hi - lo, z = VILLA_Z((a + b) / 2);
    const frame = new THREE.Mesh(new THREE.PlaneGeometry(w + 0.05, h + 0.05), trim);
    frame.rotation.y = out * Math.PI / 2; frame.position.set(x + out * 0.006, (lo + hi) / 2, z);
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
    pane.rotation.y = out * Math.PI / 2; pane.position.set(x + out * 0.012, (lo + hi) / 2, z);
    g.add(frame, pane);
  };
  for (const [x, out] of [[X1, 1], [X0, -1]] as const) {
    side(x, out, -7.15, -6.45, 1.42, 1.95, tinted); // door window
    side(x, out, -6.35, -5.75, 1.42, 1.95, tinted); // rear cab window, behind the B-pillar
    side(x, out, -4.3, -3.5, 1.75, 2.25, frosted); // the patient compartment: frosted for privacy
  }
  // Windscreen on the cab front (Blender y -7.3, facing the gate), a little narrower than the cab.
  const ws = new THREE.Mesh(new THREE.PlaneGeometry(X1 - X0 - 0.25, 0.55), tinted);
  ws.position.set(MID, 1.68, VILLA_Z(-7.3) + 0.012);
  const wsFrame = new THREE.Mesh(new THREE.PlaneGeometry(X1 - X0 - 0.2, 0.6), trim);
  wsFrame.position.set(MID, 1.68, VILLA_Z(-7.3) + 0.006);
  g.add(wsFrame, ws);
  // Two frosted windows in the rear doors (Blender y -1.86, facing the house).
  for (const dx of [-0.42, 0.42]) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.5), frosted);
    p.rotation.y = Math.PI;
    p.position.set(MID + dx, 2.05, VILLA_Z(-1.86) - 0.012);
    g.add(p);
  }
  return g;
}
