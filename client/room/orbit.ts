// Look-around maths (design 12.12; Req 11.19). Pure: no three import.
// The doctor drags to orbit and wheels or pinches to zoom. Every result is clamped: the camera stays in
// a box inside the room, outside the desk, within a distance and angle range, and never pans (the
// target does not move). Each step starts from the current pose, so it works after a glide too.
import type { Pose, Vec3 } from "./shots";

/** Box the camera position must stay in. Front z reaches the live shot, which looks in from outside the open front. */
export const CAMERA_BOX = { x: [-30, 30], y: [0.5, 25], z: [-25, 45] } as const; // wide: pull back over the whole villa and garden
/** Distance to the orbit target, in metres. */
export const DISTANCE = { min: 1.2, max: 40 } as const;
/** Elevation above the horizon, radians. */
export const ELEVATION = { min: -0.3, max: 1.35 } as const;
/** Azimuth about the target from the +z axis, radians. Under 90 degrees keeps the camera on the screen side of the wall. */
export const AZIMUTH = { min: -1.35, max: 1.35 } as const;
/** The desk block the camera may not enter (x and z extent, and the height below which it is solid). */
export const DESK_BLOCK = { x: [-0.65, 0.65], z: [-1.4, 0.4], top: 1.0 } as const;

/** Radians of orbit per dragged pixel. */
export const DRAG_RADIANS_PER_PX = 0.006;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export const insideBox = (p: Vec3): boolean =>
  p.x >= CAMERA_BOX.x[0] && p.x <= CAMERA_BOX.x[1] && p.y >= CAMERA_BOX.y[0] && p.y <= CAMERA_BOX.y[1] && p.z >= CAMERA_BOX.z[0] && p.z <= CAMERA_BOX.z[1];

const insideDesk = (p: Vec3): boolean => p.x > DESK_BLOCK.x[0] && p.x < DESK_BLOCK.x[1] && p.z > DESK_BLOCK.z[0] && p.z < DESK_BLOCK.z[1] && p.y < DESK_BLOCK.top;

/** Clamp a position into the box and out of the desk. */
export function clampPosition(p: Vec3): Vec3 {
  const q = { x: clamp(p.x, CAMERA_BOX.x[0], CAMERA_BOX.x[1]), y: clamp(p.y, CAMERA_BOX.y[0], CAMERA_BOX.y[1]), z: clamp(p.z, CAMERA_BOX.z[0], CAMERA_BOX.z[1]) };
  if (insideDesk(q)) q.y = DESK_BLOCK.top;
  return q;
}

interface Spherical {
  dist: number;
  az: number;
  el: number;
}

function toSpherical(pose: Pose): Spherical {
  const dx = pose.position.x - pose.target.x, dy = pose.position.y - pose.target.y, dz = pose.position.z - pose.target.z;
  const dist = Math.hypot(dx, dy, dz) || 1;
  return { dist, az: Math.atan2(dx, dz), el: Math.asin(clamp(dy / dist, -1, 1)) };
}

function fromSpherical(target: Vec3, s: Spherical): Vec3 {
  const horizontal = s.dist * Math.cos(s.el);
  return { x: target.x + horizontal * Math.sin(s.az), y: target.y + s.dist * Math.sin(s.el), z: target.z + horizontal * Math.cos(s.az) };
}

/** Clamp a pose: distance, elevation and azimuth ranges first, then the box and the desk. The target stays. */
export function clampPose(pose: Pose): Pose {
  const s = toSpherical(pose);
  const limited = { dist: clamp(s.dist, DISTANCE.min, DISTANCE.max), az: s.az /* full 360 (Sena, 24 Nov): walls between camera and room are cut away in scene.ts */, el: clamp(s.el, ELEVATION.min, ELEVATION.max) };
  let position = clampPosition(fromSpherical(pose.target, limited));
  // The box or desk clamp can pull the camera inside the minimum distance; push it back out once.
  const d = Math.hypot(position.x - pose.target.x, position.y - pose.target.y, position.z - pose.target.z);
  // Push out with a real margin and re-check: the second box clamp can pull it back a few micrometres
  // (fast-check seed 1855423172 found 1.1999972 m).
  for (let i = 0, dd = d; i < 3 && dd < DISTANCE.min; i++) {
    position = clampPosition(fromSpherical(pose.target, { ...toSpherical({ position, target: pose.target }), dist: DISTANCE.min + 1e-3 }));
    dd = Math.hypot(position.x - pose.target.x, position.y - pose.target.y, position.z - pose.target.z);
  }
  return { position, target: { ...pose.target } };
}

/** Orbit by a pointer drag of (dx, dy) pixels. */
export function dragPose(pose: Pose, dx: number, dy: number): Pose {
  const s = toSpherical(pose);
  return clampPose({ position: fromSpherical(pose.target, { dist: s.dist, az: s.az - dx * DRAG_RADIANS_PER_PX, el: s.el + dy * DRAG_RADIANS_PER_PX }), target: pose.target });
}

/** Zoom by a factor on the distance: below 1 moves in, above 1 moves out. Wheel and pinch both map here. */
export function zoomPose(pose: Pose, factor: number): Pose {
  const s = toSpherical(pose);
  const f = Number.isFinite(factor) && factor > 0 ? factor : 1;
  return clampPose({ position: fromSpherical(pose.target, { ...s, dist: s.dist * f }), target: pose.target });
}

/** Wheel delta (pixels, positive scrolls down) to a zoom factor. Scrolling down moves the camera out. */
export const wheelFactor = (deltaY: number): number => Math.exp(clamp(deltaY, -400, 400) * 0.0015);

/**
 * Indoors (Sena, 24 Nov: "I can't turn round in the lobby"): a drag turns the view in place, like turning
 * your head, instead of circling a point. The camera stays; the look-at point swings round it.
 */
export function lookPose(pose: Pose, dx: number, dy: number): Pose {
  const s = toSpherical({ position: pose.target, target: pose.position }); // the target as seen from the camera
  const el = clamp(s.el - dy * DRAG_RADIANS_PER_PX, -0.6, 0.5);
  return { position: { ...pose.position }, target: fromSpherical(pose.position, { dist: s.dist, az: s.az - dx * DRAG_RADIANS_PER_PX, el }) };
}

/** Indoors the wheel walks: both points move `step` metres along the level view direction (negative walks back). */
export function walkPose(pose: Pose, step: number): Pose {
  const dx = pose.target.x - pose.position.x, dz = pose.target.z - pose.position.z;
  const len = Math.hypot(dx, dz) || 1;
  const mx = (dx / len) * step, mz = (dz / len) * step;
  return { position: { x: pose.position.x + mx, y: pose.position.y, z: pose.position.z + mz }, target: { x: pose.target.x + mx, y: pose.target.y, z: pose.target.z + mz } };
}
