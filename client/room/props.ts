// Room props, all built in code (design 12.2, 12.9; Req 11.1). No textures, no models, no loading.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { LOBBY_OFFSET_X } from "./shots";
import type { AnchorTable, CrowdKind } from "./crowd";
import { BACK_WALL_Z, DOOR, HEAD_Y, LIVE, PEOPLE_Z, SEAT_X } from "./layout";
import type { EntranceSample } from "./entrance";

/** One scale constant: people are about 1.75 units tall; desk and chairs are sized from it. */
export const HUMAN = 1.75;

// Warm clinic palette (Req 10.9): warm walls and wood, one teal accent, red kept for the warning.
// The props are colour-coded the way clinics code them: yellow sharps bin with a red lid, white basin,
// mint exam couch.
const COLORS = {
  wall: 0xe9e0d3, floor: 0xc9a67a, shell: 0xf7f3ec, satin: 0x2a3438, teal: 0x0e6b63, coat: 0xffffff,
  skin: 0xe2b48f, hair: 0x9c968f, doctorHair: 0x4a3a2e, wood: 0xd8bb8f, leaf: 0x4f8f6b, pot: 0xb8653f,
  leather: 0x2f2926, legWood: 0x8a643f, sweater: 0xc08b5c, denim: 0x3e4b5e, slacks: 0x2f363c,
  mint: 0x9cc8b8, porcelain: 0xfbfbf8, chrome: 0xc9ced1, sharps: 0xf2c230, sharpsLid: 0xc0392b,
};

type Role = "shell" | "satin" | "matte" | "bowl";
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
          : role === "bowl"
            ? new THREE.MeshPhysicalMaterial({ color, roughness: 0.45, metalness: 0.1, side: THREE.DoubleSide })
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

interface Outfit {
  top: number;
  trousers: number;
  hair: number;
  /** White coat: glossy shell material and an open collar. Otherwise a matte knit top. */
  coat?: boolean;
  /** Crowd figures have no face (design 12.2, 12.16). */
  faceless?: boolean;
  /** Long hair down the back or a bun (Sena, 24 Nov: women too, not only men). */
  hairStyle?: "short" | "long" | "bun";
}

/** A capsule from one point to another: upper arms and forearms. */
function limb(parent: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3, radius: number, mat: THREE.Material): THREE.Mesh {
  const dir = to.clone().sub(from);
  const mesh = part(parent, new THREE.CapsuleGeometry(radius, Math.max(dir.length() - 2 * radius, 0.01), 4, 10), mat, 0, 0, 0);
  mesh.position.copy(from).add(to).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return mesh;
}

/** Simple face: eyes with a catch-light, brows in the hair colour and a soft smile. Faces +z like the body. */
function face(g: THREE.Group, s: number, hair: number): void {
  const ink = material("satin", 0x1f2326);
  const shine = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const brow = material("matte", hair);
  for (const side of [-1, 1]) {
    part(g, new THREE.SphereGeometry(0.019 * s, 16, 12), ink, side * 0.045 * s, 1.445 * s, 0.117 * s);
    const glint = new THREE.Mesh(new THREE.SphereGeometry(0.006 * s, 8, 6), shine);
    glint.position.set((side * 0.045 + 0.006) * s, 1.452 * s, 0.134 * s);
    g.add(glint);
    const b = part(g, new THREE.CapsuleGeometry(0.007 * s, 0.03 * s, 4, 8), brow, side * 0.047 * s, 1.49 * s, 0.108 * s);
    b.rotation.z = Math.PI / 2 + side * 0.18;
  }
  const smile = part(g, new THREE.TorusGeometry(0.026 * s, 0.006 * s, 6, 18, Math.PI * 0.8), material("matte", 0xa65f4f), 0, 1.398 * s, 0.121 * s);
  smile.rotation.z = Math.PI + Math.PI * 0.1; // arc opens upward: a smile
}

/** Stethoscope round the doctor's neck: teal tube behind the neck, earpieces on one side, chest piece on the other. */
function stethoscope(g: THREE.Group, s: number): void {
  const tubeM = material("satin", COLORS.teal);
  const metal = new THREE.MeshPhysicalMaterial({ color: COLORS.chrome, roughness: 0.2, metalness: 0.9 });
  const p = (x: number, y: number, z: number) => new THREE.Vector3(x * s, y * s, z * s);
  const curve = new THREE.CatmullRomCurve3([
    p(-0.055, 1.06, 0.175), p(-0.072, 1.17, 0.16), p(-0.08, 1.28, 0.07), p(-0.06, 1.3, -0.04), p(0, 1.3, -0.075),
    p(0.06, 1.3, -0.04), p(0.08, 1.28, 0.07), p(0.075, 1.15, 0.165), p(0.07, 1.02, 0.18), p(0.065, 0.94, 0.185),
  ]);
  part(g, new THREE.TubeGeometry(curve, 64, 0.011 * s, 8, false), tubeM, 0, 0, 0);
  for (const dx of [-0.018, 0.018]) part(g, new THREE.CapsuleGeometry(0.006 * s, 0.05 * s, 4, 8), metal, (-0.055 + dx) * s, 1.03 * s, 0.18 * s); // earpieces
  const bell = part(g, new THREE.CylinderGeometry(0.032 * s, 0.032 * s, 0.016 * s, 24), metal, 0.065 * s, 0.925 * s, 0.195 * s);
  bell.rotation.x = Math.PI / 2; // chest piece faces out
}

/** Exported so portrait.ts can build its own copy of the figure (design 12.14). */
export function person(o: Outfit): THREE.Group {
  const g = new THREE.Group();
  const s = HUMAN / 1.75;
  const skin = material("matte", COLORS.skin);
  const top = material(o.coat ? "shell" : "matte", o.top);
  const legs = material("matte", o.trousers);
  for (const side of [-1, 1]) {
    const x = side * 0.1 * s;
    part(g, new THREE.CapsuleGeometry(0.085 * s, 0.4 * s, 4, 12), legs, x, 0.5 * s, 0.25 * s).rotation.x = Math.PI / 2; // thigh (seated)
    part(g, new THREE.CapsuleGeometry(0.075 * s, 0.4 * s, 4, 12), legs, x, 0.28 * s, 0.5 * s); // shin
    part(g, box(0.13 * s, 0.08 * s, 0.26 * s, 0.03), material("satin", 0x2a2522), x, 0.04 * s, 0.56 * s); // shoe
  }
  part(g, box(0.42 * s, 0.6 * s, 0.26 * s, 0.08), top, 0, 0.95 * s, 0); // torso
  // Arms in two parts: upper arm hangs from the shoulder, forearm reaches forward; the hand sits on its end.
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x * s, y * s, z * s);
  const seatArms: THREE.Object3D[] = [];
  const armPivots: THREE.Group[] = [];
  const walkArms = new THREE.Group();
  walkArms.visible = false;
  for (const side of [-1, 1]) {
    const shoulder = v(side * 0.23, 1.17, 0), elbow = v(side * 0.25, 0.9, 0.06), wrist = v(side * 0.17, 0.84, 0.32);
    part(g, new THREE.SphereGeometry(0.062 * s, 14, 10), top, shoulder.x, shoulder.y, shoulder.z);
    seatArms.push(limb(g, shoulder, elbow, 0.055 * s, top), limb(g, elbow, wrist, 0.05 * s, top));
    const hand = part(g, new THREE.SphereGeometry(0.052 * s, 14, 10), skin, wrist.x, wrist.y, wrist.z + 0.03 * s);
    hand.scale.set(0.85, 0.7, 1.15);
    seatArms.push(hand);
    // Standing arms (Claude Code): hang from the shoulder and swing with the stride while walking.
    const pivot = new THREE.Group();
    pivot.position.copy(shoulder);
    part(pivot, new THREE.CapsuleGeometry(0.052 * s, 0.42 * s, 4, 10), top, side * 0.015 * s, -0.27 * s, 0);
    part(pivot, new THREE.SphereGeometry(0.05 * s, 12, 10), skin, side * 0.02 * s, -0.55 * s, 0.01 * s);
    walkArms.add(pivot);
    armPivots.push(pivot);
  }
  g.add(walkArms);
  g.userData.arms = { seated: seatArms, walk: walkArms, pivots: armPivots };
  part(g, new THREE.CylinderGeometry(0.05 * s, 0.06 * s, 0.08 * s, 14), skin, 0, 1.27 * s, 0); // neck
  if (o.coat) {
    stethoscope(g, s); // the one accent on the doctor
  } else {
    part(g, new THREE.TorusGeometry(0.085 * s, 0.03 * s, 8, 20), top, 0, 1.24 * s, 0).rotation.x = Math.PI / 2; // knit collar
  }
  const head = part(g, new THREE.SphereGeometry(0.13 * s, 24, 18), skin, 0, 1.42 * s, 0);
  head.scale.set(1, 1.12, 1);
  const cap = part(g, new THREE.SphereGeometry(0.14 * s, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.55), material("matte", o.hair), 0, 1.45 * s, -0.01 * s);
  cap.rotation.x = -0.35;
  const hairM = material("matte", o.hair);
  if (o.hairStyle === "long") {
    const back = part(g, new THREE.CapsuleGeometry(0.115 * s, 0.26 * s, 4, 14), hairM, 0, 1.33 * s, -0.07 * s);
    back.scale.set(1.05, 1, 0.6);
    for (const sx of [-1, 1]) part(g, new THREE.CapsuleGeometry(0.035 * s, 0.2 * s, 4, 8), hairM, sx * 0.12 * s, 1.36 * s, 0.0);
  } else if (o.hairStyle === "bun") {
    part(g, new THREE.SphereGeometry(0.07 * s, 16, 12), hairM, 0, 1.52 * s, -0.12 * s);
  }
  if (!o.faceless) face(g, s, o.hair);
  return g;
}

export interface RoomAnchors {
  /** Centre of the wall screen face, where the CSS3D transcript and chart panel sits (layout.ts). */
  wallScreen: THREE.Vector3;
  doctorHead: THREE.Vector3;
  patientHead: THREE.Vector3;
  /** Desk top centre: the note sheet rises from here. */
  desk: THREE.Vector3;
  /** Above the desk: the floating warning. */
  warning: THREE.Vector3;
  doctor: THREE.Group;
  patient: THREE.Group;
  /** Legs for the entrance walk, swapped in for the seated legs while the patient walks. */
  patientLegs: { seated: THREE.Object3D[]; walk: THREE.Group; pivots: [THREE.Group, THREE.Group] };
  /**
   * Empty pivot on the door hinge (floor plan position from DOOR in layout.ts). The scene sets its
   * rotation.y to the door angle every frame; the door leaf hangs from it and runs along local -z.
   */
  door: THREE.Group;
}

/** Wall screen: a thin frame and dark glass set on the back wall, glass flush with the wall surface (design 12.13). */
function wallScreen(): THREE.Group {
  const g = new THREE.Group();
  const w = LIVE.wall.world.w, h = LIVE.wall.world.h, c = LIVE.wall.center;
  const rim = 0.045;
  const glass = part(g, box(w, h, 0.004, 0.002), material("satin", 0x1f2a2e), c.x, c.y, BACK_WALL_Z + 0.002);
  glass.castShadow = false;
  void rim; // no frame (Sena, 24 Nov: "no background, more premium"): the screen reads as words on the wall
  return g;
}

/** Standing legs for the walk: two hip pivots with a leg and a shoe each. */
function walkLegs(color: number = COLORS.denim): { group: THREE.Group; pivots: [THREE.Group, THREE.Group] } {
  const group = new THREE.Group();
  const legs = material("matte", color);
  const shoe = material("satin", 0x2a2522);
  const pivots = [-1, 1].map((side) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.1, 0.62, 0);
    part(pivot, new THREE.CapsuleGeometry(0.075, 0.4, 4, 12), legs, 0, -0.3, 0);
    part(pivot, box(0.13, 0.08, 0.26, 0.03), shoe, 0, -0.58, 0.05);
    group.add(pivot);
    return pivot;
  }) as [THREE.Group, THREE.Group];
  group.visible = false;
  return { group, pivots };
}

/** Pose the patient and the door pivot from an entrance sample (entrance.ts). */
export function applyEntrance(a: RoomAnchors, s: EntranceSample): void {
  const walking = s.sit < 0.5;
  a.patient.visible = s.visible;
  a.patientLegs.walk.visible = walking;
  for (const m of a.patientLegs.seated) m.visible = !walking;
  const swing = Math.sin(s.stride) * 0.55;
  poseArms(a.patient, walking, walking ? swing : 0);
  a.patientLegs.pivots[0].rotation.x = swing;
  a.patientLegs.pivots[1].rotation.x = -swing;
  const bob = s.stage === "walking" ? Math.abs(Math.sin(s.stride)) * 0.025 : s.stage === "sitting" ? -Math.sin(Math.PI * s.sit) * 0.03 : 0;
  a.patient.position.set(s.x, bob, s.z);
  a.patient.rotation.y = s.heading;
  a.door.rotation.y = s.door;
}

const DESK_TOP = 0.775;

/** Exam room: shell, desk, chairs, doctor, patient and clinic props. Open to the camera. */
export function buildRoom(): { group: THREE.Group; anchors: RoomAnchors } {
  const g = new THREE.Group();
  const wall = material("matte", COLORS.wall);
  const W = 7, D = 5, H = 3.5;
  const zMid = BACK_WALL_Z + D / 2;

  // Floor, back wall with a skirting board, side walls. The front is open.
  part(g, box(W, 0.1, D, 0.01), material("satin", COLORS.floor), 0, -0.042, zMid); // top 8 mm above the villa ground, so the green lawn under it can no longer flicker through (Sena, 4 Dec)
  part(g, box(W, H, 0.1, 0.01), wall, 0, H / 2, BACK_WALL_Z - 0.05);
  part(g, box(W, 0.1, 0.03, 0.005), material("shell", COLORS.shell), 0, 0.05, BACK_WALL_Z + 0.015);
  part(g, box(0.1, H, D, 0.01), wall, -W / 2 - 0.05, H / 2, zMid);
  // Right wall with a doorway (DOOR in layout.ts): back piece, front piece and a lintel over the door.
  const zBack = BACK_WALL_Z, zFront = BACK_WALL_Z + D;
  const dz0 = DOOR.centerZ - DOOR.width / 2, dz1 = DOOR.centerZ + DOOR.width / 2;
  part(g, box(0.1, H, dz0 - zBack, 0.01), wall, W / 2 + 0.05, H / 2, (zBack + dz0) / 2);
  part(g, box(0.1, H, zFront - dz1, 0.01), wall, W / 2 + 0.05, H / 2, (dz1 + zFront) / 2);
  part(g, box(0.1, H - DOOR.height, DOOR.width, 0.01), wall, W / 2 + 0.05, (H + DOOR.height) / 2, DOOR.centerZ);
  // A warm corridor behind the doorway so the opening reads as a door, not a hole.
  part(g, box(0.05, DOOR.height + 0.4, DOOR.width + 1.2, 0.01), material("matte", 0xd9cdbb), W / 2 + 1.2, DOOR.height / 2, DOOR.centerZ);
  part(g, box(1.2, 0.05, DOOR.width + 1.2, 0.01), material("satin", COLORS.floor), W / 2 + 0.6, -0.02, DOOR.centerZ);
  // Door casing in light wood.
  const casing = material("satin", COLORS.wood);
  for (const z of [dz0 - 0.04, dz1 + 0.04]) part(g, box(0.06, DOOR.height + 0.06, 0.08, 0.01), casing, W / 2 - 0.01, (DOOR.height + 0.06) / 2, z);
  part(g, box(0.06, 0.08, DOOR.width + 0.16, 0.01), casing, W / 2 - 0.01, DOOR.height + 0.04, DOOR.centerZ);
  // Coved back corners: the wall curves into the side walls instead of meeting at a hard edge.
  for (const sx of [-1, 1]) {
    const cove = part(g, new THREE.CylinderGeometry(0.45, 0.45, H, 24, 1, true, 0, Math.PI / 2), material("bowl", COLORS.wall), sx * (W / 2 - 0.45), H / 2, BACK_WALL_Z + 0.45);
    cove.rotation.y = sx > 0 ? Math.PI / 2 : Math.PI;
  }
  // Soft indirect light: warm glowing cove strips along the top of the walls (emissive, not lights).
  const glow = new THREE.MeshBasicMaterial({ color: 0xffe2b8, toneMapped: false });
  const strip = (w: number, d: number, x: number, z: number) => { const m = new THREE.Mesh(box(w, 0.02, d, 0.005), glow); m.position.set(x, H - 0.12, z); g.add(m); };
  strip(W - 1.0, 0.03, 0, BACK_WALL_Z + 0.04);
  strip(0.03, D - 0.6, -W / 2 + 0.04, zMid + 0.3);
  strip(0.03, dz0 - zBack - 0.6, W / 2 - 0.04, (zBack + 0.45 + dz0) / 2);

  // One wall screen, flush on the back wall, carries the transcript, chart and record (layout.ts, panels3d.ts).
  g.add(wallScreen());

  // Desk with a clipboard, a cup and a small plant. Doctor on the left, patient on the right.
  const desk = new THREE.Group();
  part(desk, box(1.0, 0.05, 1.5, 0.02), material("satin", COLORS.wood), 0, 0.75, 0);
  for (const [lx, lz] of [[-0.44, -0.69], [0.44, -0.69], [-0.44, 0.69], [0.44, 0.69]] as const) part(desk, box(0.05, 0.73, 0.05, 0.01), material("satin", COLORS.satin), lx, 0.365, lz);
  part(desk, box(0.24, 0.012, 0.32, 0.005), material("matte", 0xa8814f), -0.12, 0.782, 0.15); // clipboard
  part(desk, box(0.2, 0.004, 0.27, 0.002), material("matte", COLORS.porcelain), -0.12, 0.79, 0.16); // paper
  part(desk, new THREE.CylinderGeometry(0.04, 0.035, 0.1, 16), material("shell", COLORS.teal), 0.22, 0.825, 0.05); // cup
  part(desk, new THREE.CylinderGeometry(0.09, 0.07, 0.14, 18), material("satin", COLORS.pot), 0.12, 0.845, -0.5); // plant pot
  for (const [px, py, pz, r] of [[0.12, 1.0, -0.5, 0.12], [0.05, 1.08, -0.45, 0.08], [0.2, 1.06, -0.55, 0.08]] as const) part(desk, new THREE.SphereGeometry(r, 14, 10), material("matte", COLORS.leaf), px, py, pz);
  desk.position.set(0, 0, PEOPLE_Z);
  g.add(desk);

  const chair = (x: number, face: number) => {
    const c = new THREE.Group();
    const leather = material("satin", COLORS.leather);
    const wood = material("satin", COLORS.legWood);
    part(c, box(0.54, 0.1, 0.52, 0.04), leather, 0, 0.46, 0);
    part(c, box(0.54, 0.5, 0.08, 0.04), leather, 0, 0.78, -0.23);
    for (const ax of [-0.29, 0.29]) part(c, box(0.05, 0.05, 0.5, 0.02), wood, ax, 0.62, 0); // arm rests
    for (const [lx, lz] of [[-0.24, -0.22], [0.24, -0.22], [-0.24, 0.22], [0.24, 0.22]] as const) part(c, box(0.045, 0.42, 0.045, 0.01), wood, lx, 0.21, lz);
    c.position.set(x, 0, PEOPLE_Z);
    c.rotation.y = face;
    g.add(c);
  };
  chair(-SEAT_X, Math.PI / 2 - 0.35);
  chair(SEAT_X, -Math.PI / 2 + 0.35);

  const doctor = person({ top: COLORS.coat, trousers: COLORS.slacks, hair: COLORS.doctorHair, coat: true });
  doctor.position.set(-SEAT_X, 0.0, PEOPLE_Z);
  doctor.rotation.y = Math.PI / 2 - 0.35;
  g.add(doctor);
  // The patient wears ordinary clothes: a camel jumper and jeans.
  const patient = person({ top: COLORS.sweater, trousers: COLORS.denim, hair: COLORS.hair, hairStyle: "bun" }); // Maria Lindqvist
  patient.position.set(SEAT_X, 0.0, PEOPLE_Z);
  patient.rotation.y = -Math.PI / 2 + 0.35;
  // person() builds the legs first: two thighs, shins and shoes per side, the first six children.
  const seatedLegs = patient.children.slice(0, 6);
  const walk = walkLegs();
  patient.add(walk.group);
  g.add(patient);
  const door = new THREE.Group();
  door.position.set(DOOR.hinge.x, 0, DOOR.hinge.z);
  g.add(door);
  // Door leaf (9.28, Claude Code): light wood, hanging from the hinge along local -z, with a chrome lever
  // and a small room plate. The scene turns the pivot; the leaf only follows.
  part(door, box(0.045, DOOR.height - 0.02, DOOR.width - 0.02, 0.012), material("satin", 0xd9bf98), -0.03, DOOR.height / 2, -DOOR.width / 2);
  const lever = part(door, box(0.02, 0.025, 0.13, 0.008), material("satin", COLORS.chrome), -0.075, 1.0, -DOOR.width + 0.14);
  lever.rotation.x = 0.05;
  part(door, box(0.012, 0.09, 0.26, 0.004), material("shell", COLORS.shell), -0.058, 1.55, -DOOR.width / 2);

  g.add(examCouch(), sinkCorner(), wallClock(), recessedLights(W, D, H));

  const anchors: RoomAnchors = {
    wallScreen: v3(LIVE.wall.center),
    doctorHead: new THREE.Vector3(-SEAT_X, HEAD_Y, PEOPLE_Z),
    patientHead: new THREE.Vector3(SEAT_X, HEAD_Y, PEOPLE_Z),
    desk: new THREE.Vector3(0, DESK_TOP + 0.05, PEOPLE_Z),
    warning: v3(LIVE.warning.center),
    doctor,
    patient,
    patientLegs: { seated: seatedLegs, walk: walk.group, pivots: walk.pivots },
    door,
  };
  return { group: g, anchors };
}

const v3 = (p: { x: number; y: number; z: number }) => new THREE.Vector3(p.x, p.y, p.z);

/** Exam couch against the back wall on the patient's side: white base, mint cushion, raised head end. */
function examCouch(): THREE.Group {
  const c = new THREE.Group();
  const white = material("shell", COLORS.shell);
  const mint = material("matte", COLORS.mint);
  part(c, box(1.8, 0.5, 0.66, 0.04), white, 0, 0.3, 0);
  part(c, box(1.84, 0.05, 0.7, 0.02), material("satin", COLORS.chrome), 0, 0.03, 0); // plinth
  part(c, box(1.3, 0.12, 0.66, 0.05), mint, -0.25, 0.61, 0);
  const back = part(c, box(0.55, 0.12, 0.66, 0.05), mint, 0.63, 0.7, 0);
  back.rotation.z = 0.35; // head end raised
  part(c, box(1.4, 0.005, 0.5, 0.002), material("matte", COLORS.porcelain), -0.2, 0.675, 0); // paper roll sheet
  part(c, new THREE.CylinderGeometry(0.07, 0.07, 0.54, 16), material("matte", COLORS.porcelain), -0.93, 0.6, 0).rotation.x = Math.PI / 2; // paper roll
  c.position.set(2.45, 0, BACK_WALL_Z + 0.38);
  return c;
}

/** Hand basin on a cabinet in the doctor's corner, a soap dispenser and a sharps bin on the counter. */
function sinkCorner(): THREE.Group {
  const s = new THREE.Group();
  const porcelain = material("shell", COLORS.porcelain);
  const chrome = material("satin", COLORS.chrome);
  part(s, box(1.1, 0.82, 0.56, 0.02), material("satin", COLORS.wood), 0, 0.41, 0); // cabinet
  part(s, box(1.14, 0.05, 0.6, 0.01), porcelain, 0, 0.845, 0); // counter
  part(s, new THREE.CylinderGeometry(0.2, 0.15, 0.06, 24), material("satin", 0xe6e8e6), -0.15, 0.85, 0.03); // basin bowl
  part(s, box(0.04, 0.22, 0.04, 0.01), chrome, -0.15, 0.98, -0.2); // tap column
  part(s, box(0.04, 0.03, 0.18, 0.01), chrome, -0.15, 1.08, -0.12); // spout
  part(s, box(0.14, 0.22, 0.08, 0.02), porcelain, -0.15, 1.35, -0.26); // soap dispenser on the wall
  part(s, box(0.06, 0.04, 0.04, 0.01), material("satin", COLORS.teal), -0.15, 1.22, -0.21);
  // Sharps bin: yellow body, red lid, the clinical colour code.
  part(s, box(0.2, 0.24, 0.16, 0.02), material("shell", COLORS.sharps), 0.36, 0.99, -0.06);
  part(s, box(0.22, 0.04, 0.18, 0.015), material("shell", COLORS.sharpsLid), 0.36, 1.13, -0.06);
  part(s, box(0.36, 0.5, 0.02, 0.01), material("shell", 0xd8dcdc), -0.15, 1.75, -0.27); // mirror
  s.position.set(-2.7, 0, BACK_WALL_Z + 0.3);
  return s;
}

/** Round wall clock on the doctor's side, high on the back wall. */
function wallClock(): THREE.Group {
  const c = new THREE.Group();
  part(c, new THREE.CylinderGeometry(0.2, 0.2, 0.04, 32), material("satin", COLORS.legWood), 0, 0, 0).rotation.x = Math.PI / 2;
  part(c, new THREE.CylinderGeometry(0.175, 0.175, 0.045, 32), material("shell", COLORS.porcelain), 0, 0, 0.003).rotation.x = Math.PI / 2;
  const hand = (len: number, angle: number) => {
    const h = part(c, box(0.012, len, 0.006, 0.002), material("satin", COLORS.satin), 0, 0, 0.03);
    h.geometry.translate(0, len / 2, 0);
    h.rotation.z = angle;
  };
  hand(0.1, -0.9);
  hand(0.14, 2.6);
  // On the left side wall, not the back wall: there it covered the transcript panel (Sena, 24 Nov).
  c.position.set(-3.47, 2.35, BACK_WALL_Z + 1.6);
  c.rotation.y = Math.PI / 2;
  return c;
}

/**
 * Ceiling with recessed downlights (Sena, 24 Nov: "the lamp set into the ceiling, lighting the whole room,
 * no chandelier"). The ceiling faces down only, so the top-down views still see into the room. The lights
 * are emissive discs; the room's fill comes from the scene lights, which stay one shadow light (11.16).
 */
function recessedLights(W: number, D: number, H: number): THREE.Group {
  const g = new THREE.Group();
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshStandardMaterial({ color: 0xf3eee6, roughness: 0.95 }));
  ceil.rotation.x = Math.PI / 2; // faces down
  ceil.position.set(0, H - 0.002, BACK_WALL_Z + D / 2);
  ceil.receiveShadow = false;
  g.add(ceil);
  const rimM = new THREE.MeshStandardMaterial({ color: 0xd9d3ca, roughness: 0.4, metalness: 0.3 });
  const lightM = new THREE.MeshBasicMaterial({ color: 0xfff6e6 });
  for (const x of [-2.2, 0, 2.2]) {
    for (const dz of [1.3, 3.5]) {
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.01, 28), rimM);
      rim.position.set(x, H - 0.006, BACK_WALL_Z + dz);
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.012, 28), lightM);
      disc.position.set(x, H - 0.01, BACK_WALL_Z + dz);
      g.add(rim, disc);
    }
  }
  return g;
}

/** Pendant lamp over the couch (unused since 24 Nov: recessed downlights instead). Emissive shade, no light of its own (one shadow light only, 11.16). */
export function pendantLamp(): THREE.Group {
  const l = new THREE.Group();
  part(l, new THREE.CylinderGeometry(0.006, 0.006, 0.9, 6), material("satin", COLORS.satin), 0, 0.45, 0);
  const glow = new THREE.MeshStandardMaterial({ color: 0xfff1d6, emissive: 0xffd9a0, emissiveIntensity: 0.9, roughness: 0.4 });
  part(l, new THREE.SphereGeometry(0.15, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.6), glow, 0, -0.04, 0).castShadow = false;
  l.position.set(2.6, 2.5, -1.3);
  return l;
}

/** Lobby palette: pale stone floor, taupe walls, walnut slats, travertine-look desk, copper-wood tops. */
const LOBBY = {
  floor: 0xe6e1d4, wall: 0xd8cdb9, stone: 0xb9a68d, vein: 0xdccfb9, slatA: 0x4a2a1a, slatB: 0x5e3622, slatBase: 0x1d110b,
  topWood: 0xb85f2a, deskWood: 0x7a4a2c, trim: 0xefe2c9, black: 0x1c1a19, rug: 0xd6cdb2, fabric: 0xd9cfba,
};

/** Wall-hung round planter: black half bowl on a bracket with a few leaves. Faces +z. */
function wallPlanter(parent: THREE.Object3D, x: number, y: number, z: number, size: number): void {
  const black = material("satin", LOBBY.black);
  part(parent, box(0.05 * size, 0.05 * size, 0.1 * size, 0.01), black, x, y + 0.02, z + 0.05 * size); // bracket
  const bowl = part(parent, new THREE.SphereGeometry(0.17 * size, 24, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), material("bowl", LOBBY.black), x, y, z + 0.17 * size);
  bowl.castShadow = false;
  const leaf = material("matte", COLORS.leaf);
  for (const [lx, ly, tilt] of [[-0.07, 0.1, 0.35], [0.0, 0.14, 0], [0.07, 0.1, -0.35]] as const) {
    const l = part(parent, new THREE.SphereGeometry(0.05 * size, 12, 10), leaf, x + lx * size, y + ly * size, z + 0.17 * size);
    l.scale.set(0.8, 1.5, 0.8);
    l.rotation.z = tilt;
  }
}

/** Ceiling pendant: thin black cord and a tube shade with a warm glowing lower end. */
function pendant(parent: THREE.Object3D, x: number, drop: number, top: number, z: number): void {
  const black = material("satin", LOBBY.black);
  const cordLen = top - drop - 0.2;
  part(parent, new THREE.CylinderGeometry(0.004, 0.004, cordLen, 6), black, x, drop + 0.2 + cordLen / 2, z).castShadow = false;
  part(parent, new THREE.CylinderGeometry(0.035, 0.035, 0.4, 16), black, x, drop + 0.2, z).castShadow = false;
  const glow = new THREE.MeshStandardMaterial({ color: 0xfff1d6, emissive: 0xffd9a0, emissiveIntensity: 1.1, roughness: 0.4 });
  part(parent, new THREE.CylinderGeometry(0.03, 0.03, 0.05, 16), glow, x, drop - 0.005, z).castShadow = false;
}

/** Lobby: marble-look reception desk with wood tops, a walnut slat wall with pendants, wall planters and a bench. */
export function buildLobby(): THREE.Group {
  const g = new THREE.Group();
  g.position.x = LOBBY_OFFSET_X;
  const backZ = -3.0;
  const H = 3.5;
  part(g, box(7, 0.1, 6, 0.01), material("shell", LOBBY.floor), 0, -0.05, -1);
  part(g, box(7, H, 0.1, 0.01), material("matte", LOBBY.wall), 0, H / 2, backZ - 0.05);
  part(g, box(0.1, H, 6, 0.01), material("matte", LOBBY.wall), -3.55, H / 2, -1);
  part(g, box(0.1, H, 6, 0.01), material("matte", LOBBY.wall), 3.55, H / 2, -1);
  part(g, box(7, 0.1, 0.03, 0.005), material("shell", COLORS.shell), 0, 0.05, backZ + 0.015); // skirting
  part(g, new THREE.CylinderGeometry(1.3, 1.3, 0.008, 40), material("matte", LOBBY.rug), 2.6, 0.004, 0.2).scale.set(1, 1, 0.7); // rug

  // Vertical wood slat wall: dark backing and 22 walnut slats, a pale cap strip on top.
  const wallX0 = 0.1, wallW = 3.3, slatH = 3.0;
  part(g, box(wallW, slatH, 0.03, 0.005), material("matte", LOBBY.slatBase), wallX0 + wallW / 2, slatH / 2, backZ + 0.015);
  const slats = 22;
  for (let i = 0; i < slats; i++) {
    const x = wallX0 + (wallW / slats) * (i + 0.5);
    part(g, box(0.06, slatH - 0.05, 0.06, 0.008), material("satin", i % 3 === 0 ? LOBBY.slatA : LOBBY.slatB), x, (slatH - 0.05) / 2 + 0.02, backZ + 0.06);
  }
  part(g, box(wallW + 0.04, 0.04, 0.12, 0.008), material("shell", LOBBY.trim), wallX0 + wallW / 2, slatH + 0.02, backZ + 0.06);
  for (const x of [0.6, 1.4, 2.2, 3.0]) pendant(g, x, 1.9 + (x === 1.4 || x === 3.0 ? 0.1 : 0), H, backZ + 0.4);

  // Wall planters on the plain wall, staggered.
  for (const [x, y, s] of [[-2.7, 1.9, 1.1], [-1.7, 1.55, 1.2], [-2.2, 1.15, 1.0], [-1.1, 1.95, 0.8]] as const) wallPlanter(g, x, y, backZ, s);

  // Reception desk: tall stone unit behind with a copper-wood top, long stone counter in front with a walnut top.
  const stone = material("shell", LOBBY.stone);
  part(g, box(0.95, 1.12, 0.7, 0.02), stone, 0.85, 0.56, -2.45);
  part(g, box(1.05, 0.04, 0.8, 0.01), material("satin", LOBBY.topWood), 0.85, 1.14, -2.45);
  part(g, box(2.2, 1.0, 0.65, 0.02), stone, 2.15, 0.5, -1.85);
  part(g, box(2.28, 0.04, 0.73, 0.01), material("satin", LOBBY.deskWood), 2.15, 1.02, -1.85);
  part(g, box(0.6, 0.04, 0.01, 0.003), material("satin", 0xd8c8a4), 2.15, 0.6, -1.52); // name plate bar
  const veins: Array<[number, number, number, number]> = [[1.4, 0.35, 0.7, 0.35], [1.9, 0.8, 0.5, -0.5], [2.6, 0.25, 0.8, 0.2], [3.0, 0.7, 0.45, -0.3]];
  for (const [vx, vy, vw, rot] of veins) part(g, box(vw, 0.006, 0.006, 0.002), material("matte", LOBBY.vein), vx, vy, -1.52).rotation.z = rot;
  for (const [vy, vw, rot] of [[0.35, 0.5, 0.4], [0.8, 0.4, -0.3]] as const) part(g, box(vw, 0.006, 0.006, 0.002), material("matte", LOBBY.vein), 0.85, vy, -2.09).rotation.z = rot;
  part(g, new THREE.CylinderGeometry(0.2, 0.2, 0.9, 28), material("satin", LOBBY.black), -0.15, 0.45, -2.2); // round bin
  // On the tall unit: a potted plant and a small white card holder.
  part(g, new THREE.CylinderGeometry(0.06, 0.05, 0.14, 16), material("shell", COLORS.porcelain), 0.7, 1.23, -2.45);
  for (const [px, py, r] of [[0.7, 1.4, 0.07], [0.66, 1.48, 0.05], [0.75, 1.46, 0.05], [0.7, 1.55, 0.04]] as const) {
    part(g, new THREE.SphereGeometry(r, 12, 10), material("matte", COLORS.leaf), px, py, -2.45).scale.set(0.8, 1.6, 0.8);
  }
  part(g, box(0.05, 0.14, 0.04, 0.008), material("shell", COLORS.porcelain), 1.15, 1.23, -2.4);

  // Waiting bench along the left wall: padded seat, low back and walnut legs.
  const bench = new THREE.Group();
  part(bench, box(1.8, 0.14, 0.5, 0.05), material("matte", LOBBY.fabric), 0, 0.44, 0);
  part(bench, box(1.8, 0.34, 0.1, 0.04), material("matte", LOBBY.fabric), 0, 0.72, -0.22);
  for (const lx of [-0.8, 0.8]) part(bench, box(0.05, 0.37, 0.4, 0.01), material("satin", LOBBY.deskWood), lx, 0.185, 0);
  bench.position.set(-2.0, 0, -2.6);
  g.add(bench);
  // Second bench on the left wall, facing into the room (crowd seat, 9.40).
  const bench2 = bench.clone();
  bench2.position.set(-3.0, 0, -0.9);
  bench2.rotation.y = Math.PI / 2;
  g.add(bench2);
  return g;
}

/** Free geometries and materials of a prop tree. Shared materials are freed too: call only on teardown. */
export function disposeProps(root: THREE.Object3D): void {
  root.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.geometry.dispose();
      if (!(o.material instanceof THREE.MeshPhysicalMaterial)) (o.material as THREE.Material).dispose();
    }
  });
  for (const m of materialCache.values()) m.dispose();
  materialCache.clear();
}

// ---- Coded lobby anchors, crowd figures and animals (9.38, 9.40; design 12.15, 12.16) -------------------------------

const lobbyPoint = (x: number, z: number) => ({ x: LOBBY_OFFSET_X + x, y: 0, z });
/**
 * Anchor table of the coded lobby (world coordinates): a short straight path from the front edge to the
 * reception desk and the two benches built in buildLobby(). The crowd runs on it while the villa loads or fails.
 */
export const CODED_LOBBY_ANCHORS: AnchorTable = {
  gate: lobbyPoint(0, 2.2),
  path: [lobbyPoint(0, 1.2), lobbyPoint(0, -0.1), lobbyPoint(0, -1.4)],
  benches: [
    { position: lobbyPoint(-2.0, -2.6), facing: 0 },
    { position: lobbyPoint(-3.0, -0.9), facing: Math.PI / 2 },
  ],
  pets: [lobbyPoint(-1.9, -1.3), lobbyPoint(-0.7, -1.0)],
  door: lobbyPoint(0, -2.1),
};

/** Palettes for crowd people: ordinary clothes in the clinic's muted range, one per arrival. */
export const CROWD_PALETTES: readonly Outfit[] = [
  { top: 0x6f8f8a, trousers: 0x3e4b5e, hair: 0x4a3a2e, faceless: true },
  { top: 0xc08b5c, trousers: 0x2f363c, hair: 0x9c968f, faceless: true, hairStyle: "bun" },
  { top: 0xa65f4f, trousers: 0x4a4f57, hair: 0x2b2420, faceless: true },
  { top: 0xb5677d, trousers: 0x5b5144, hair: 0xb48a5a, faceless: true, hairStyle: "long" },
  { top: 0xd9cfba, trousers: 0x3e4b5e, hair: 0x2b2420, faceless: true, hairStyle: "long" },
  { top: 0x7c8c62, trousers: 0x2f363c, hair: 0x3a2f28, faceless: true },
];

export interface PersonFigure {
  group: THREE.Group;
  /** The seated legs that person() builds first (two thighs, shins and shoes per side). */
  seated: THREE.Object3D[];
  walk: THREE.Group;
  pivots: [THREE.Group, THREE.Group];
}
/** A crowd person: the person() builder with its own palette, plus standing legs for the walk. */
export function crowdPerson(o: Outfit): PersonFigure {
  const group = person({ ...o, faceless: false }); // Sena, 24 Nov: crowd people get eyes and a smile too
  const seated = group.children.slice(0, 6);
  const walk = walkLegs(o.trousers);
  group.add(walk.group);
  return { group, seated, walk: walk.group, pivots: walk.pivots };
}
/** Seated on a bench or standing and walking. `stride` is the metres walked so far. */
/** Arms hang and swing opposite the legs while standing; they rest forward while seated. */
export function poseArms(g: THREE.Object3D, standing: boolean, swing: number): void {
  const a = g.userData.arms as { seated: THREE.Object3D[]; walk: THREE.Group; pivots: THREE.Group[] } | undefined;
  if (!a) return;
  a.walk.visible = standing;
  for (const m of a.seated) m.visible = !standing;
  a.pivots[0]!.rotation.x = -swing * 0.8;
  a.pivots[1]!.rotation.x = swing * 0.8;
}
export function poseCrowdPerson(f: PersonFigure, seated: boolean, moving: boolean, stride: number): void {
  f.walk.visible = !seated;
  for (const m of f.seated) m.visible = seated;
  const swing = moving ? Math.sin(stride * 4.5) * 0.55 : 0;
  f.pivots[0].rotation.x = swing;
  f.pivots[1].rotation.x = -swing;
  poseArms(f.group, !seated, swing);
  f.group.position.y = moving ? Math.abs(Math.sin(stride * 4.5)) * 0.025 : 0;
}

export interface AnimalFigure {
  kind: Exclude<CrowdKind, "person">;
  group: THREE.Group;
  /** Body pivot at the middle of the trunk; tilts up when the animal sits. */
  torso: THREE.Group;
  head: THREE.Group;
  tail: THREE.Group;
  /** Front left, front right, hind left, hind right. Each pivots at the top of the leg. */
  legs: [THREE.Group, THREE.Group, THREE.Group, THREE.Group];
}

const ANIMAL = {
  dog: { coat: 0xc9a06b, ear: 0x8a643f, collar: 0xb4503c, scale: 1 },
  cat: { coat: 0xb8b2a8, ear: 0x8d8780, collar: 0x0e6b63, scale: 0.55 },
};
const LEG = 0.42;
const SIT_TILT = -0.85;

/**
 * Cat or dog from capsules and spheres, in the rounded style of person(): trunk, head with snout and ears,
 * four legs on pivots, a tail on a pivot and a collar. Faces +z, origin on the ground under the trunk.
 * The dog follows the reference model in docs/design/villa (sitting, collar); the cat is the same build, smaller,
 * with pointed ears and a thin raised tail.
 */
export function animal(kind: "cat" | "dog"): AnimalFigure {
  const c = ANIMAL[kind];
  const coat = material("matte", c.coat);
  const ear = material("matte", c.ear);
  const dark = material("satin", 0x1f2326);
  const group = new THREE.Group();
  const torso = new THREE.Group();
  group.add(torso);
  part(torso, new THREE.CapsuleGeometry(0.12, 0.5, 4, 12), coat, 0, 0, 0).rotation.x = Math.PI / 2; // trunk
  part(torso, new THREE.SphereGeometry(0.115, 14, 10), coat, 0, -0.01, -0.2); // haunch
  part(torso, new THREE.SphereGeometry(0.11, 14, 10), coat, 0, 0.01, 0.2); // chest

  const legs = [[-1, 0.2], [1, 0.2], [-1, -0.2], [1, -0.2]].map(([side, z]) => {
    const pivot = new THREE.Group();
    pivot.position.set(side! * 0.075, -0.07, z!);
    part(pivot, new THREE.CapsuleGeometry(0.04, LEG - 0.07 - 0.08, 4, 8), coat, 0, -(LEG - 0.07) / 2, 0);
    part(pivot, new THREE.SphereGeometry(0.048, 10, 8), coat, 0, -(LEG - 0.07) + 0.03, 0.015).scale.set(1, 0.7, 1.4); // paw
    torso.add(pivot);
    return pivot;
  }) as AnimalFigure["legs"];

  const head = new THREE.Group();
  head.position.set(0, 0.13, 0.36);
  torso.add(head);
  part(head, new THREE.SphereGeometry(0.1, 16, 12), coat, 0, 0, 0);
  const snout = part(head, new THREE.SphereGeometry(0.058, 12, 10), coat, 0, -0.03, kind === "dog" ? 0.1 : 0.07);
  snout.scale.set(0.9, 0.8, kind === "dog" ? 1.4 : 1);
  part(head, new THREE.SphereGeometry(0.017, 8, 6), dark, 0, -0.012, kind === "dog" ? 0.17 : 0.12); // nose
  for (const side of [-1, 1]) {
    if (kind === "dog") {
      const e = part(head, new THREE.SphereGeometry(0.05, 10, 8), ear, side * 0.085, 0.03, -0.01); // floppy ear
      e.scale.set(0.45, 1.1, 0.8);
      e.rotation.z = side * 0.35;
    } else {
      const e = part(head, new THREE.ConeGeometry(0.04, 0.09, 8), ear, side * 0.06, 0.1, -0.01); // pointed ear
      e.rotation.z = -side * 0.2;
    }
  }
  part(torso, new THREE.TorusGeometry(0.1, 0.016, 8, 20), material("matte", c.collar), 0, 0.075, 0.28);

  const tail = new THREE.Group();
  tail.position.set(0, 0.04, -0.3);
  torso.add(tail);
  const tailLen = kind === "dog" ? 0.26 : 0.34;
  part(tail, new THREE.CapsuleGeometry(kind === "dog" ? 0.028 : 0.018, tailLen, 4, 8), coat, 0, 0, -tailLen / 2).rotation.x = Math.PI / 2;

  group.scale.setScalar(c.scale);
  const fig: AnimalFigure = { kind, group, torso, head, tail, legs };
  poseAnimal(fig, false, false, 0);
  return fig;
}

/** Sit (hind legs folded, chest up) or stand; while moving the legs swing in diagonal pairs. */
export function poseAnimal(f: AnimalFigure, sitting: boolean, moving: boolean, stride: number): void {
  const [fl, fr, hl, hr] = f.legs;
  if (sitting) {
    f.torso.position.y = 0.35;
    f.torso.rotation.x = SIT_TILT;
    f.head.rotation.x = -SIT_TILT * 0.8;
    for (const l of [fl, fr]) {
      l.rotation.x = -SIT_TILT;
      l.scale.y = 1.2;
    }
    for (const l of [hl, hr]) {
      l.rotation.x = -1.5 - SIT_TILT;
      l.scale.y = 1;
    }
    f.tail.rotation.x = -0.15 - SIT_TILT;
    return;
  }
  const swing = moving ? Math.sin(stride * 7) * 0.6 : 0;
  f.torso.position.y = LEG + (moving ? Math.abs(Math.sin(stride * 7)) * 0.015 : 0);
  f.torso.rotation.x = 0;
  f.head.rotation.x = 0;
  for (const l of f.legs) l.scale.y = 1;
  fl.rotation.x = swing;
  hr.rotation.x = swing;
  fr.rotation.x = -swing;
  hl.rotation.x = -swing;
  f.tail.rotation.x = (f.kind === "dog" ? 0.7 : 0.9) + (moving ? Math.sin(stride * 7) * 0.12 : 0);
}
