// Patient entrance timeline (design 12.11; Req 11.20). Pure: no three import, no clock of its own.
// Visual only: it adds no visit state. The scene feeds it the view model's `patient` field and the time,
// and applies the sample it returns to the door pivot and the patient figure.
import { DOOR, ENTRANCE_PATH, PATIENT_SEAT_YAW } from "./layout";
import type { PatientPhase } from "./viewModel";

/** Seconds: door opens, patient walks, sits, door closes behind. Total 2.6 s (Req 11.20: 2 to 3 s). */
export const ENTRANCE = {
  openStart: 0,
  openEnd: 0.4,
  walkStart: 0.4,
  walkEnd: 2.0,
  sitEnd: 2.6,
  closeStart: 1.0,
  closeEnd: 1.4,
} as const;
export const ENTRANCE_SECONDS = ENTRANCE.sitEnd;

export type EntranceStage = "absent" | "opening" | "walking" | "sitting" | "seated";

export interface EntranceSample {
  stage: EntranceStage;
  /** Patient figure shown. False only while absent. */
  visible: boolean;
  /** Door leaf angle in radians, 0 closed up to DOOR.swing. */
  door: number;
  /** Floor position and yaw of the figure. */
  x: number;
  z: number;
  heading: number;
  /** Stride phase in radians while walking, else 0. Drives the swinging legs. */
  stride: number;
  /** 0 standing in the walk pose, 1 seated. The legs swap at 0.5. */
  sit: number;
}

const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
const smooth = (t: number) => {
  const k = clamp01(t);
  return k * k * (3 - 2 * k);
};

/** Door angle at `t` seconds after Begin: opens, stays open while the patient passes, then closes. */
export function doorAngleAt(t: number): number {
  const open = smooth((t - ENTRANCE.openStart) / (ENTRANCE.openEnd - ENTRANCE.openStart));
  const close = smooth((t - ENTRANCE.closeStart) / (ENTRANCE.closeEnd - ENTRANCE.closeStart));
  return DOOR.swing * open * (1 - close);
}

const segLengths = ENTRANCE_PATH.slice(1).map((p, i) => Math.hypot(p.x - ENTRANCE_PATH[i]!.x, p.z - ENTRANCE_PATH[i]!.z));
const PATH_LENGTH = segLengths.reduce((a, b) => a + b, 0);
/** Strides per metre walked, in radians of leg swing phase. */
const STRIDE_PER_METRE = 5.2;

/** Position and heading at fraction `f` of the path. */
function pathAt(f: number): { x: number; z: number; heading: number; dist: number } {
  let left = clamp01(f) * PATH_LENGTH;
  const dist = left;
  for (let i = 0; i < segLengths.length; i++) {
    const a = ENTRANCE_PATH[i]!, b = ENTRANCE_PATH[i + 1]!;
    const len = segLengths[i]!;
    if (left <= len || i === segLengths.length - 1) {
      const k = len === 0 ? 1 : Math.min(1, left / len);
      return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, heading: Math.atan2(b.x - a.x, b.z - a.z), dist };
    }
    left -= len;
  }
  const last = ENTRANCE_PATH[ENTRANCE_PATH.length - 1]!;
  return { x: last.x, z: last.z, heading: PATIENT_SEAT_YAW, dist };
}

const lerpAngle = (a: number, b: number, t: number) => {
  let d = (b - a) % (2 * Math.PI);
  if (d > Math.PI) d -= 2 * Math.PI;
  if (d < -Math.PI) d += 2 * Math.PI;
  return a + d * t;
};

const SEAT = ENTRANCE_PATH[ENTRANCE_PATH.length - 1]!;

/** The sample for `t` seconds after Begin. */
export function entranceAt(t: number): EntranceSample {
  if (t >= ENTRANCE.sitEnd) return seatedSample();
  const door = doorAngleAt(t);
  if (t < ENTRANCE.walkStart) {
    const p = pathAt(0);
    return { stage: "opening", visible: t >= 0.15, door, x: p.x, z: p.z, heading: p.heading, stride: 0, sit: 0 };
  }
  if (t < ENTRANCE.walkEnd) {
    const p = pathAt((t - ENTRANCE.walkStart) / (ENTRANCE.walkEnd - ENTRANCE.walkStart));
    return { stage: "walking", visible: true, door, x: p.x, z: p.z, heading: p.heading, stride: p.dist * STRIDE_PER_METRE, sit: 0 };
  }
  const k = smooth((t - ENTRANCE.walkEnd) / (ENTRANCE.sitEnd - ENTRANCE.walkEnd));
  const end = pathAt(1);
  return { stage: "sitting", visible: true, door, x: SEAT.x, z: SEAT.z, heading: lerpAngle(end.heading, PATIENT_SEAT_YAW, k), stride: 0, sit: k };
}

export const seatedSample = (): EntranceSample => ({ stage: "seated", visible: true, door: 0, x: SEAT.x, z: SEAT.z, heading: PATIENT_SEAT_YAW, stride: 0, sit: 1 });
export const absentSample = (): EntranceSample => ({ stage: "absent", visible: false, door: 0, x: SEAT.x, z: SEAT.z, heading: PATIENT_SEAT_YAW, stride: 0, sit: 1 });

export interface Entrance {
  /** Tell the timeline what the view model says now. Starts the walk on absent to entering. */
  sync(patient: PatientPhase, nowSec: number, reducedMotion: boolean): void;
  sample(nowSec: number): EntranceSample;
}

/**
 * Follows the view model's `patient` field. The walk plays only on the change from `absent` to
 * `entering` with motion allowed. Anything else snaps: a first sync mid-visit (a view switch), reduced
 * motion, `seated` (the visit ended mid-walk) and `absent` (back to idle, no animation).
 */
export function createEntrance(): Entrance {
  let prev: PatientPhase | undefined;
  let startSec: number | undefined; // set while a walk is playing
  let mode: "absent" | "seated" | "walk" = "absent";
  return {
    sync(patient, nowSec, reducedMotion) {
      if (patient === "absent") {
        mode = "absent";
        startSec = undefined;
      } else if (patient === "seated") {
        mode = "seated";
        startSec = undefined;
      } else if (mode === "walk") {
        // still entering: keep the walk going
      } else if (prev === "absent" && !reducedMotion) {
        mode = "walk";
        startSec = nowSec;
      } else {
        mode = "seated";
        startSec = undefined;
      }
      if (reducedMotion && mode === "walk") {
        mode = "seated";
        startSec = undefined;
      }
      prev = patient;
    },
    sample(nowSec) {
      if (mode === "absent") return absentSample();
      if (mode === "seated" || startSec === undefined) return seatedSample();
      const t = nowSec - startSec;
      if (t >= ENTRANCE.sitEnd) {
        mode = "seated";
        startSec = undefined;
        return seatedSample();
      }
      return entranceAt(Math.max(0, t));
    },
  };
}
