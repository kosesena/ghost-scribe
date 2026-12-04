// Camera shots and motion (design 12.4, 12.9; Req 11.6, 11.15). Pure: no three import.
import type { ShotName } from "./viewModel";

/** The four views the doctor can pick from the control bar (design 12.12). `live` is also the live shot. */
export type CameraView = "live" | "doctor" | "door" | "corner";
export const CAMERA_VIEWS: readonly CameraView[] = ["live", "doctor", "door", "corner"];
/** Every named pose: the three model shots and the extra views. `live` is shared. */
/** Villa approach (Sena, 24 Nov): idle opens on the garden ("outside"); "enter" walks in to reception. */
export type Approach = "outside" | "enter" | "overview";
/** "arrive": the wide view of the whole exam room as the patient comes in (Sena, 4 Dec). */
export type PoseName = ShotName | CameraView | Approach | "arrive";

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
export const LOBBY_OFFSET_X = -30; // far from the room, so a 360 orbit never sees it
/** Front edge (z) of the coded exam room; the villa's exam_slot is aligned to it (props.ts: back wall -2.35, depth 5). */
export const VILLA_EXAM_FRONT_Z = 2.65;
/** Villa world z for a Blender y in villa.blend (glTF: z = -y), once aligned: VILLA_Z(7) is the exam room front. */
export const VILLA_Z = (blenderY: number) => VILLA_EXAM_FRONT_Z + 7 - blenderY; // exam_slot is at Blender (-6.5, 7)
/** The exam room sits left of the hall (Sena, 4 Dec): villa world x = Blender x + 6.5 once aligned. */
export const VILLA_DX = 6.5;
export const VILLA_X = (blenderX: number) => blenderX + VILLA_DX;
/** Vertical field of view in degrees. Narrow, so the room reads as a diorama. */
export const CAMERA_FOV = 30;
/** Vertical field of view inside the villa reception, where the visitor looks round in place. */
export const INDOOR_FOV = 62;
/** Length of a move between shots, in seconds. */
export const MOVE_SECONDS = 0.9;

// The live shot sits a little above eye height in front of the open side of the room, so the people,
// desk and props fill the lower two thirds and the wall cards float on the back wall above them.
// layout.ts places every panel from this pose; tests/room-framing.test.ts checks the fit.
export const SHOTS: Record<PoseName, Pose> = {
  // Pulled back so the slat wall, desk, planters and bench all fit at 1280x720; the card floats closer to the camera.
  // Reception inside the villa: just inside the front door, looking at the desk and the slat wall.
  lobby: { position: { x: VILLA_X(3.0), y: 1.9, z: VILLA_Z(0.3) }, target: { x: VILLA_X(-1.1), y: 1.2, z: VILLA_Z(3.3) } },
  // Outside: from beyond the garden gate, the whole villa, garden, ambulance and the vet next door.
  outside: { position: { x: VILLA_X(6), y: 8, z: VILLA_Z(-22) }, target: { x: VILLA_X(0), y: 1.8, z: VILLA_Z(2) } },
  // Overview (Sena: "I need to see everything"): high above the site, roofs lifted, every room in view.
  overview: { position: { x: VILLA_X(6), y: 34, z: VILLA_Z(-16) }, target: { x: VILLA_X(0), y: 0, z: VILLA_Z(5) } },
  // Just inside the door, in the middle of the 7 m wide hall, so the visitor can turn all the way round.
  enter: { position: { x: VILLA_X(0.6), y: 1.65, z: VILLA_Z(1.6) }, target: { x: VILLA_X(-0.2), y: 1.3, z: VILLA_Z(6.2) } }, // Kiro's desk on the left, the waiting patients across the hall
  live: { position: { x: 0, y: 2.4, z: 5.0 }, target: { x: 0, y: 1.4, z: -1 } },
  // Wide arrival: the whole room, ceiling lights to floor, while the visit starts; the camera moves in to `live`
  // when the first warning fires, so the warning card is read up close (scene.ts, wideUntilWarn).
  arrive: { position: { x: 0, y: 2.5, z: 8.0 }, target: { x: 0, y: 1.45, z: -1 } },
  note: { position: { x: 0, y: 2.1, z: 4.4 }, target: { x: 0, y: 1.5, z: 0.6 } },
  // Doctor's view: from the doctor's side of the room, behind and left of the seat, across the desk to the patient and the wall screen.
  // Far enough back that the doctor's speech bubble stays beyond the CSS3D near distance (tests/room-framing.test.ts).
  doctor: { position: { x: -2.6, y: 1.9, z: 1.6 }, target: { x: 0.9, y: 1.5, z: -2.3 } },
  // From the door: inside the right wall at the doorway, looking along the room to the desk and the screen.
  door: { position: { x: 3.1, y: 1.6, z: 1.9 }, target: { x: -0.4, y: 1.3, z: -1.0 } },
  // Exam corner: from the front left, toward the couch and the back right corner.
  corner: { position: { x: -3.0, y: 1.8, z: 3.4 }, target: { x: 1.7, y: 1.0, z: -1.6 } },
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
export function startMove(current: Pose, shot: PoseName, nowSec: number, reducedMotion: boolean): CameraMove {
  return { from: current, to: SHOTS[shot], startSec: nowSec, durationSec: reducedMotion ? 0 : MOVE_SECONDS };
}

export function poseAt(move: CameraMove, nowSec: number): Pose {
  if (move.durationSec <= 0 || nowSec - move.startSec >= move.durationSec) return move.to;
  return lerpPose(move.from, move.to, easeInOutCubic((nowSec - move.startSec) / move.durationSec));
}

export function moveDone(move: CameraMove, nowSec: number): boolean {
  return move.durationSec <= 0 || nowSec - move.startSec >= move.durationSec;
}

/** A move that holds `pose` (used while the doctor drags: no glide left to finish). */
export const holdAt = (pose: Pose, nowSec: number): CameraMove => ({ from: pose, to: pose, startSec: nowSec, durationSec: 0 });
