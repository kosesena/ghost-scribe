// Live-shot layout (design 12.4; Req 11.4). Pure: no three import.
// The panels are planned in screen pixels for a 1280x720 window (minus the control bar), then turned
// into world positions and sizes on planes of fixed depth. Props (frames, monitor) and the CSS3D
// objects both read the result, so the screens and their panels always line up.
// tests/room-framing.test.ts re-checks the plan with three's own camera projection.
import { CAMERA_FOV, LOBBY_OFFSET_X, SHOTS, type Pose, type Vec3 } from "./shots";

/** Height of the fixed control bar, in CSS pixels. The room fills the rest of the window. */
export const BAR_HEIGHT = 56;
/** Reference viewport for the live shot: 1280x720 less the control bar. */
export const REF_VIEWPORT = { w: 1280, h: 720 - BAR_HEIGHT };

/** Panel text is laid out at this size in CSS pixels. */
export const PANEL_FONT_PX = 16;
/** Smallest allowed on-screen text in the live shot at the reference viewport (Req 11.4). */
export const MIN_SCREEN_TEXT_PX = 14;

interface Basis {
  pos: Vec3;
  right: Vec3;
  up: Vec3;
  fwd: Vec3;
}
const sub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a: Vec3, b: Vec3): Vec3 => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const norm = (a: Vec3): Vec3 => {
  const l = Math.hypot(a.x, a.y, a.z) || 1;
  return { x: a.x / l, y: a.y / l, z: a.z / l };
};

function basis(pose: Pose): Basis {
  const fwd = norm(sub(pose.target, pose.position));
  const right = norm(cross(fwd, { x: 0, y: 1, z: 0 }));
  return { pos: pose.position, fwd, right, up: cross(right, fwd) };
}

/** World point to viewport pixels (x right, y down) for a perspective camera at `pose`. */
export function project(pose: Pose, p: Vec3, vw = REF_VIEWPORT.w, vh = REF_VIEWPORT.h, fovDeg = CAMERA_FOV): { x: number; y: number; depth: number } {
  const b = basis(pose);
  const d = sub(p, b.pos);
  const depth = dot(d, b.fwd);
  const t = Math.tan((fovDeg * Math.PI) / 360);
  const nx = dot(d, b.right) / (depth * t * (vw / vh));
  const ny = dot(d, b.up) / (depth * t);
  return { x: ((nx + 1) / 2) * vw, y: ((1 - ny) / 2) * vh, depth };
}

/** Viewport pixel to the world point where its ray meets the plane z = `planeZ`. */
export function unproject(pose: Pose, sx: number, sy: number, planeZ: number, vw = REF_VIEWPORT.w, vh = REF_VIEWPORT.h, fovDeg = CAMERA_FOV): Vec3 {
  const b = basis(pose);
  const t = Math.tan((fovDeg * Math.PI) / 360);
  const nx = (sx / vw) * 2 - 1;
  const ny = 1 - (sy / vh) * 2;
  const dir = {
    x: b.fwd.x + b.right.x * nx * t * (vw / vh) + b.up.x * ny * t,
    y: b.fwd.y + b.right.y * nx * t * (vw / vh) + b.up.y * ny * t,
    z: b.fwd.z + b.right.z * nx * t * (vw / vh) + b.up.z * ny * t,
  };
  const k = (planeZ - b.pos.z) / dir.z;
  return { x: b.pos.x + dir.x * k, y: b.pos.y + dir.y * k, z: planeZ };
}

/** A panel: its CSS layout size and where it sits in the world. */
export interface PanelPlacement {
  px: { w: number; h: number };
  world: { w: number; h: number };
  center: Vec3;
  /** Rotation about x, in radians, applied to flat screens so they face the live camera. 0 for billboards. */
  tilt: number;
}

/** Screen rect (pixels in the reference viewport) for a panel, and the depth plane it lives on. */
interface ScreenPlan {
  x: number;
  y: number;
  w: number;
  /** CSS layout size. On-screen size is about `w` wide; height follows the CSS aspect. */
  px: { w: number; h: number };
  z: number;
  /** Flat screen: tilt toward the camera, hinged on the top edge or turned about the centre. */
  flat?: "top" | "centre";
}

function placeOnPlane(pose: Pose, s: ScreenPlan): PanelPlacement {
  // Width from the top edge; height keeps the CSS aspect so text is not stretched.
  const left = unproject(pose, s.x, s.y, s.z);
  const right = unproject(pose, s.x + s.w, s.y, s.z);
  const w = right.x - left.x;
  const h = (w * s.px.h) / s.px.w;
  const center = { x: (left.x + right.x) / 2, y: left.y - h / 2, z: s.z };
  if (!s.flat) return { px: s.px, world: { w, h }, center, tilt: 0 };
  // Face the camera in pitch: rotating about x by -a turns the panel's normal up toward the camera.
  const a = Math.atan2(pose.position.y - center.y, pose.position.z - center.z);
  if (s.flat === "top") {
    // Hinged on the top edge against the wall: the bottom swings out toward the room.
    center.y = left.y - (h / 2) * Math.cos(a);
    center.z = s.z + (h / 2) * Math.sin(a);
  }
  return { px: s.px, world: { w, h }, center, tilt: -a };
}

/** Seated head centre and lateral position of the doctor (-x) and patient (+x). */
export const SEAT_X = 1.05;
export const HEAD_Y = 1.42;
export const PEOPLE_Z = -0.5;
/** Back wall plane of the exam room. The wall screen sits flush on it (design 12.13). */
export const BACK_WALL_Z = -2.35;
/** The glass is the wall surface; the CSS3D panel floats a hair in front so it never z-fights with it. */
export const WALL_PANEL_Z = BACK_WALL_Z + 0.02;

/**
 * Door in the right side wall near the front (design 12.11, Req 11.20). Position and swing data only:
 * the door mesh reads this, and so does the entrance path. The leaf hangs from the hinge edge and runs
 * along -z when closed; it swings into the room (toward -x) by `swing` radians about the vertical axis
 * through `hinge`. The hinge is on the front edge, so the open leaf lies across the front of the room,
 * not across the path.
 */
export const DOOR = {
  /** Inner face of the right wall. */
  wallX: 3.5,
  /** Middle of the doorway along z. */
  centerZ: 1.7,
  width: 0.9,
  height: 2.1,
  /** Hinge position on the floor plan: the front edge of the doorway. */
  hinge: { x: 3.5, z: 1.7 + 0.45 },
  /** Largest opening angle of the leaf, in radians (about 80 degrees). */
  swing: 1.4,
} as const;

/** Yaw of the seated patient (facing the doctor, a little toward the camera). */
export const PATIENT_SEAT_YAW = -Math.PI / 2 + 0.35;

/**
 * Where the patient walks (design 12.11): outside the door, through the doorway, across the front of the
 * room, then to the chair. Points are x, z on the floor. The last point is the seat.
 */
export const ENTRANCE_PATH: readonly { x: number; z: number }[] = [
  { x: DOOR.wallX + 0.3, z: DOOR.centerZ },
  { x: DOOR.wallX - 0.7, z: DOOR.centerZ - 0.15 },
  { x: 1.9, z: 0.2 },
  { x: SEAT_X, z: PEOPLE_Z },
];

// Screen plan for the live shot (reference viewport 1280x664). Every card is drawn at about 0.92
// screen px per CSS px (16 px text shows at about 14.7 px), so a card is only as big as its text needs.
// One wall screen holds transcript, chart and record (with the profile card) flush on the back wall.
// Bubbles sit beside the heads and the warning floats over the desk between the people. The people,
// desk and props stay clear below and between.
const PLAN = {
  // Wall to wall (Sena: "no scrolling, there is a lot of room, everything can fit"): as wide as the side walls
  // allow (under 6.8 m) and within the 40 % card budget; columns zoom to fit rather than scroll (panels3d).
  wall: { x: 110, y: 12, w: 1060, px: { w: 1146, h: 212 }, z: WALL_PANEL_Z },
  bubbleDoctor: { x: 60, y: 258, w: 276, px: { w: 300, h: 112 }, z: -0.2 },
  bubblePatient: { x: 944, y: 258, w: 276, px: { w: 300, h: 112 }, z: -0.2 },
  // Bigger, so two warnings fit whole (Sena, 26 Nov: the visit view should look better).
  warning: { x: 466, y: 240, w: 348, px: { w: 378, h: 168 }, z: -0.25 },
} satisfies Record<string, ScreenPlan>;

export const LIVE = {
  wall: placeOnPlane(SHOTS.live, PLAN.wall),
  warning: placeOnPlane(SHOTS.live, PLAN.warning),
  bubbleDoctor: placeOnPlane(SHOTS.live, PLAN.bubbleDoctor),
  bubblePatient: placeOnPlane(SHOTS.live, PLAN.bubblePatient),
};
export type LivePanel = keyof typeof LIVE;

/** Off the live shot: note sheet (rises from the desk) and the lobby panel. Sized for their own shots. */
export const NOTE_SHEET = { px: { w: 760, h: 480 }, world: { w: 2.2, h: 1.39 }, tilt: 0, center: { x: 0, y: 1.55, z: 0.6 } };
// Inside the villa hall, about 2 m in front of the lobby camera and turned toward it, so its text stays at
// 14 px or more while the reception is in frame (Sena, 24 Nov).
export const LOBBY_SIGN = { px: { w: 300, h: 200 }, world: { w: 0.8, h: 0.533 }, tilt: 0, yaw: 0.95, center: { x: 1.39 + 6.5, y: 1.67, z: 2.65 + 7 - 1.61 } }; // villa Blender (1.39, 1.61), see VILLA_X / VILLA_Z

/**
 * CSS3D world scale. The scene is built in metres, but CSS3DRenderer works in CSS pixels: with metre
 * units every panel sat a few CSS pixels from the CSS camera, and Chrome clipped or dropped the nearest
 * ones (the lobby text, the whole note sheet). The CSS scene and camera are scaled up by this factor
 * so panel elements render at roughly their own pixel size and well beyond the near plane.
 */
export const CSS_SCALE = 200;

/** World units per CSS pixel of a panel. */
export const worldPerPx = (p: { px: { w: number }; world: { w: number } }): number => p.world.w / p.px.w;

/**
 * Vertical field of view for a viewport aspect. Narrower than the reference (a taller window) widens
 * the vertical angle so the live shot keeps its horizontal framing and no panel is cut at the sides.
 */
export function fovFor(aspect: number): number {
  const ref = REF_VIEWPORT.w / REF_VIEWPORT.h;
  if (aspect >= ref) return CAMERA_FOV;
  const t = (Math.tan((CAMERA_FOV * Math.PI) / 360) * ref) / aspect;
  return (Math.atan(t) * 360) / Math.PI;
}
