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

// The live shot sits a little above eye height in front of the open side of the room, so the people,
// desk and props fill the lower two thirds and the wall cards float on the back wall above them.
// layout.ts places every panel from this pose; tests/room-framing.test.ts checks the fit.
export const SHOTS: Record<ShotName, Pose> = {
  // Pulled back so the slat wall, desk, planters and bench all fit at 1280x720; the card floats closer to the camera.
  lobby: { position: { x: LOBBY_OFFSET_X + 0.2, y: 1.9, z: 5.7 }, target: { x: LOBBY_OFFSET_X + 0.2, y: 1.5, z: -1.3 } },
  live: { position: { x: 0, y: 2.4, z: 5.0 }, target: { x: 0, y: 1.4, z: -1 } },
  note: { position: { x: 0, y: 2.1, z: 4.4 }, target: { x: 0, y: 1.5, z: 0.6 } },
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
