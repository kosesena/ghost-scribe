// Room props, all built in code (design 12.2, 12.9; Req 11.1). No textures, no models, no loading.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { LOBBY_OFFSET_X } from "./shots";
import { BACK_WALL_Z, HEAD_Y, LIVE, PEOPLE_Z, SEAT_X } from "./layout";

/** One scale constant: people are about 1.75 units tall; desk and chairs are sized from it. */
export const HUMAN = 1.75;

// Clinical palette (Req 10.9): pale surfaces, one teal accent, red reserved for the warning.
const COLORS = { wall: 0xf1f3f0, floor: 0xdfe3df, shell: 0xfafbfa, satin: 0x2a3438, teal: 0x0e6b63, coat: 0xffffff, skin: 0xe6b894, hair: 0x3a2f2a, doctorHair: 0x6b5a4a, wood: 0xcfd5d0, leaf: 0x4f8f6b, pot: 0xb9c2bd };

type Role = "shell" | "satin" | "matte";
const materialCache = new Map<string, THREE.MeshPhysicalMaterial>();
/** Material by role: glossy shell, dark satin, matte fabric. Shared, so geometry stays cheap. */
function material(role: Role, color: number): THREE.MeshPhysicalMaterial {
  const key = `${role}:${color}`;
  let m = materialCache.get(key);
  if (!m) {
    m =
      role === "shell"
        ? new THREE.MeshPhysicalMaterial({ color, roughness: 0.3, clearcoat: 0.25, clearcoatRoughness: 0.4 })
        : role === "satin"
          ? new THREE.MeshPhysicalMaterial({ color, roughness: 0.45, metalness: 0.1 })
          : new THREE.MeshPhysicalMaterial({ color, roughness: 0.85 });
    materialCache.set(key, m);
  }
  return m;
}

/** Add a mesh to a group with shadows on. Every prop goes through here. */
function part(parent: THREE.Object3D, geometry: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}
const box = (w: number, h: number, d: number, r = 0.02) => new RoundedBoxGeometry(w, h, d, 3, r);

function person(coatOrTop: number, hair: number, withCoat: boolean): THREE.Group {
  const g = new THREE.Group();
  const s = HUMAN / 1.75;
  const skin = material("matte", COLORS.skin);
  const top = material(withCoat ? "shell" : "matte", coatOrTop);
  part(g, new THREE.CapsuleGeometry(0.1 * s, 0.4 * s, 4, 12), material("satin", 0x39434a), -0.1 * s, 0.5 * s, 0.25 * s).rotation.x = Math.PI / 2; // thighs (seated)
  part(g, new THREE.CapsuleGeometry(0.09 * s, 0.4 * s, 4, 12), material("satin", 0x39434a), -0.1 * s, 0.28 * s, 0.5 * s); // shins
  part(g, box(0.42 * s, 0.6 * s, 0.26 * s, 0.08), top, 0, 0.95 * s, 0); // torso
  part(g, new THREE.CapsuleGeometry(0.055 * s, 0.35 * s, 4, 10), top, -0.26 * s, 0.9 * s, 0.1 * s).rotation.x = 0.7; // arms
  part(g, new THREE.CapsuleGeometry(0.055 * s, 0.35 * s, 4, 10), top, 0.26 * s, 0.9 * s, 0.1 * s).rotation.x = 0.7;
  const head = part(g, new THREE.SphereGeometry(0.13 * s, 24, 18), skin, 0, 1.42 * s, 0);
  head.scale.set(1, 1.12, 1);
  const cap = part(g, new THREE.SphereGeometry(0.14 * s, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.55), material("matte", hair), 0, 1.45 * s, -0.01 * s);
  cap.rotation.x = -0.35;
  return g;
}

export interface RoomAnchors {
  /** Centre of the wall screen face, where the CSS3D transcript and chart panel sits (layout.ts). */
  wallScreen: THREE.Vector3;
  /** Centre of the second screen face (record panel). */
  secondScreen: THREE.Vector3;
  doctorHead: THREE.Vector3;
  patientHead: THREE.Vector3;
  /** Desk top centre: the note sheet rises from here. */
  desk: THREE.Vector3;
  /** Above the desk: the floating warning. */
  warning: THREE.Vector3;
  doctor: THREE.Group;
  patient: THREE.Group;
}

export const WALL_SCREEN = { width: LIVE.wall.world.w, height: LIVE.wall.world.h };
export const SECOND_SCREEN = { width: LIVE.record.world.w, height: LIVE.record.world.h };
const DESK_TOP = 0.775;

/** Exam room: shell, desk, chairs, doctor, patient, wall screen frame, second screen. Open to the camera. */
export function buildRoom(): { group: THREE.Group; anchors: RoomAnchors } {
  const g = new THREE.Group();
  const wall = material("shell", COLORS.wall);
  const W = 7, D = 5, H = 3.3;
  const zMid = BACK_WALL_Z + D / 2;

  // Floor, back wall, side walls, ceiling light panel. The front is open.
  part(g, box(W, 0.1, D, 0.01), material("shell", COLORS.floor), 0, -0.05, zMid);
  part(g, box(W, H, 0.1, 0.01), wall, 0, H / 2, BACK_WALL_Z - 0.05);
  part(g, box(0.1, H, D, 0.01), wall, -W / 2 - 0.05, H / 2, zMid);
  part(g, box(0.1, H, D, 0.01), wall, W / 2 + 0.05, H / 2, zMid);
  part(g, box(1.6, 0.04, 0.6, 0.01), new THREE.MeshBasicMaterial({ color: 0xffffff }), 0, H - 0.04, -0.4); // ceiling light panel

  // Wall screen: thin satin frame; the CSS3D panel sits just in front of it.
  const ws = LIVE.wall.center;
  // Frames sit just behind their panels, tilted the same way (layout.ts tilts screens toward the camera).
  const behind = (tilt: number, d: number) => new THREE.Vector3(0, Math.sin(tilt) * d, -Math.cos(tilt) * d);
  const wf = part(g, box(WALL_SCREEN.width + 0.12, WALL_SCREEN.height + 0.12, 0.05, 0.02), material("satin", COLORS.satin), ws.x, ws.y, ws.z);
  wf.position.add(behind(LIVE.wall.tilt, 0.04));
  wf.rotation.x = LIVE.wall.tilt;

  // Desk and chairs. Doctor on the left, patient on the right, facing each other and angled to the camera.
  const desk = new THREE.Group();
  part(desk, box(1.0, 0.05, 1.5, 0.02), material("shell", COLORS.wood), 0, 0.75, 0);
  for (const [lx, lz] of [[-0.44, -0.69], [0.44, -0.69], [-0.44, 0.69], [0.44, 0.69]] as const) part(desk, box(0.05, 0.73, 0.05, 0.01), material("satin", COLORS.satin), lx, 0.365, lz);
  desk.position.set(0, 0, PEOPLE_Z);
  g.add(desk);

  const chair = (x: number, face: number) => {
    const c = new THREE.Group();
    part(c, box(0.5, 0.06, 0.5, 0.03), material("matte", 0x6d7d84), 0, 0.46, 0);
    part(c, box(0.5, 0.55, 0.06, 0.03), material("matte", 0x6d7d84), 0, 0.78, -0.22);
    for (const [lx, lz] of [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]] as const) part(c, box(0.04, 0.44, 0.04, 0.01), material("satin", COLORS.satin), lx, 0.22, lz);
    c.position.set(x, 0, PEOPLE_Z);
    c.rotation.y = face;
    g.add(c);
  };
  chair(-SEAT_X, Math.PI / 2 - 0.35);
  chair(SEAT_X, -Math.PI / 2 + 0.35);

  const doctor = person(COLORS.coat, COLORS.doctorHair, true);
  doctor.position.set(-SEAT_X, 0.0, PEOPLE_Z);
  doctor.rotation.y = Math.PI / 2 - 0.35;
  g.add(doctor);
  const patient = person(COLORS.teal, COLORS.hair, false);
  patient.position.set(SEAT_X, 0.0, PEOPLE_Z);
  patient.rotation.y = -Math.PI / 2 + 0.35;
  g.add(patient);

  // Second screen on a desk arm (read-only record panel).
  // Its frame sits behind the CSS3D record panel; the arm runs from the desk top to the frame.
  const rc = LIVE.record.center;
  const recBottom = { y: rc.y - (SECOND_SCREEN.height / 2) * Math.cos(LIVE.record.tilt), z: rc.z - (SECOND_SCREEN.height / 2) * Math.sin(LIVE.record.tilt) };
  const armLen = Math.max(0.05, recBottom.y - DESK_TOP + 0.03);
  part(g, box(0.05, armLen, 0.05, 0.01), material("satin", COLORS.satin), rc.x, DESK_TOP + armLen / 2, recBottom.z - 0.06);
  const mf = part(g, box(SECOND_SCREEN.width + 0.06, SECOND_SCREEN.height + 0.06, 0.04, 0.015), material("satin", COLORS.satin), rc.x, rc.y, rc.z);
  mf.position.add(behind(LIVE.record.tilt, 0.03));
  mf.rotation.x = LIVE.record.tilt;

  const anchors: RoomAnchors = {
    wallScreen: new THREE.Vector3(ws.x, ws.y, ws.z),
    secondScreen: new THREE.Vector3(rc.x, rc.y, rc.z),
    doctorHead: new THREE.Vector3(-SEAT_X, HEAD_Y, PEOPLE_Z),
    patientHead: new THREE.Vector3(SEAT_X, HEAD_Y, PEOPLE_Z),
    desk: new THREE.Vector3(0, DESK_TOP + 0.05, PEOPLE_Z),
    warning: new THREE.Vector3(LIVE.warning.center.x, LIVE.warning.center.y, LIVE.warning.center.z),
    doctor,
    patient,
  };
  return { group: g, anchors };
}

/** Lobby: reception desk, two benches, a plant and a sign board. Offset along x from the exam room. */
export function buildLobby(): THREE.Group {
  const g = new THREE.Group();
  g.position.x = LOBBY_OFFSET_X;
  part(g, box(7, 0.1, 6, 0.01), material("shell", COLORS.floor), 0, -0.05, -1);
  part(g, box(7, 3.1, 0.1, 0.01), material("shell", COLORS.wall), 0, 1.55, -3.05);
  part(g, box(2.2, 1.0, 0.7, 0.04), material("shell", COLORS.shell), 0, 0.5, -1.8); // reception desk
  part(g, box(2.2, 0.06, 0.8, 0.02), material("shell", COLORS.teal), 0, 1.03, -1.8);
  for (const x of [-2.4, 2.4]) {
    part(g, box(1.4, 0.08, 0.45, 0.03), material("matte", 0x6d7d84), x, 0.45, 0.4);
    part(g, box(1.4, 0.4, 0.06, 0.03), material("matte", 0x6d7d84), x, 0.7, 0.2);
  }
  part(g, new THREE.CylinderGeometry(0.2, 0.16, 0.4, 20), material("shell", COLORS.pot), 3.0, 0.2, -2.3);
  part(g, new THREE.SphereGeometry(0.4, 20, 16), material("matte", COLORS.leaf), 3.0, 0.8, -2.3);
  part(g, new THREE.SphereGeometry(0.28, 20, 16), material("matte", COLORS.leaf), 3.2, 1.2, -2.2);
  part(g, box(1.6, 0.7, 0.05, 0.02), material("satin", COLORS.satin), 0, 2.2, -2.95); // sign board
  return g;
}

/** Free geometries and materials of a prop tree. Shared materials are freed too: call only on teardown. */
export function disposeProps(root: THREE.Object3D): void {
  root.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.geometry.dispose();
      if (o.material instanceof THREE.MeshBasicMaterial) o.material.dispose();
    }
  });
  for (const m of materialCache.values()) m.dispose();
  materialCache.clear();
}
