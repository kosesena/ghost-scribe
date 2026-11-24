// Camera shots and motion (design 12.4, 12.9; Req 11.6, 11.15). Pure: no three import.
import type { ShotName } from "./viewModel";

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}
export interface Pose {
  position: Vec3;
  target: Vec3;
}

/** The lobby group sits this far along -x from the exam room. */
export const LOBBY_OFFSET_X = -9;
/** Vertical field of view in degrees. Narrow, so the room reads as a diorama. */
export const CAMERA_FOV = 30;
/** Length of a move between shots, in seconds. */
export const MOVE_SECONDS = 0.9;

// Starting framing. The live shot is re-checked against the panels in task 9.16.
export const SHOTS: Record<ShotName, Pose> = {
  lobby: { position: { x: LOBBY_OFFSET_X, y: 1.9, z: 8.5 }, target: { x: LOBBY_OFFSET_X, y: 1.1, z: -0.5 } },
  live: { position: { x: 0, y: 1.9, z: 9 }, target: { x: 0, y: 1.35, z: -0.8 } },
  note: { position: { x: 0.2, y: 1.9, z: 6.6 }, target: { x: 0.1, y: 1.0, z: -0.2 } },
};

export function easeInOutCubic(t: number): number {
  const c = Math.min(1, Math.max(0, t));
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const lerpVec = (a: Vec3, b: Vec3, t: number): Vec3 => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), z: lerp(a.z, b.z, t) });
export const lerpPose = (a: Pose, b: Pose, t: number): Pose => ({
  position: lerpVec(a.position, b.position, t),
  target: lerpVec(a.target, b.target, t),
});

export interface CameraMove {
  from: Pose;
  to: Pose;
  startSec: number;
  durationSec: number;
}

/**
 * Start a move toward a shot. `current` is where the camera is now, so a request in the middle of a
 * move starts from the current position. With reduced motion the duration is 0: the camera cuts.
 */
export function startMove(current: Pose, shot: ShotName, nowSec: number, reducedMotion: boolean): CameraMove {
  return { from: current, to: SHOTS[shot], startSec: nowSec, durationSec: reducedMotion ? 0 : MOVE_SECONDS };
}

export function poseAt(move: CameraMove, nowSec: number): Pose {
  if (move.durationSec <= 0 || nowSec - move.startSec >= move.durationSec) return move.to;
  return lerpPose(move.from, move.to, easeInOutCubic((nowSec - move.startSec) / move.durationSec));
}

export function moveDone(move: CameraMove, nowSec: number): boolean {
  return move.durationSec <= 0 || nowSec - move.startSec >= move.durationSec;
}
