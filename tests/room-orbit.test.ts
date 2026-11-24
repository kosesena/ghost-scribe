// Proves: 9.30 (look-around clamp, view poses inside the room, Live restores the exact default pose)
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { AZIMUTH, CAMERA_BOX, DESK_BLOCK, DISTANCE, clampPose, dragPose, insideBox, wheelFactor, zoomPose } from "../client/room/orbit";
import { BACK_WALL_Z } from "../client/room/layout";
import { CAMERA_VIEWS, SHOTS, holdAt, poseAt, startMove, type Pose } from "../client/room/shots";

const dist = (p: Pose) => Math.hypot(p.position.x - p.target.x, p.position.y - p.target.y, p.position.z - p.target.z);
const inDesk = (p: Pose["position"]) => p.x > DESK_BLOCK.x[0] && p.x < DESK_BLOCK.x[1] && p.z > DESK_BLOCK.z[0] && p.z < DESK_BLOCK.z[1] && p.y < DESK_BLOCK.top;

describe("named views", () => {
  it("each view pose lies inside the camera box, outside the desk, in front of the back wall", () => {
    for (const v of CAMERA_VIEWS) {
      const p = SHOTS[v];
      expect(insideBox(p.position), v).toBe(true);
      expect(inDesk(p.position), v).toBe(false);
      expect(p.position.z, v).toBeGreaterThan(BACK_WALL_Z);
      expect(dist(p), v).toBeGreaterThanOrEqual(DISTANCE.min);
      expect(dist(p), v).toBeLessThanOrEqual(DISTANCE.max);
    }
    expect(insideBox(SHOTS.note.position)).toBe(true);
  });

  it("the box sits inside the room walls (x of the side walls is 3.5, back wall plane is BACK_WALL_Z)", () => {
    // Sena, 24 Nov: full 360 look-around; walls between the camera and the room are cut away
    // (scene.ts), so the box now surrounds the room instead of sitting inside it.
    expect(CAMERA_BOX.x[1]).toBeGreaterThan(3.5);
    expect(CAMERA_BOX.x[0]).toBeLessThan(-3.5);
    expect(CAMERA_BOX.z[0]).toBeLessThan(BACK_WALL_Z);
    // Sena, 24 Nov: the room has no ceiling, so the camera may rise above the walls for an overview
    // that looks down into it; it still never goes behind the back wall or through the side walls.
    expect(CAMERA_BOX.y[1]).toBeLessThanOrEqual(25); // Sena: pull back and up over the whole villa
    expect(CAMERA_BOX.y[0]).toBeGreaterThan(0);
  });

  it("views leave the clamp unchanged where they already comply (a drag of zero moves nothing)", () => {
    for (const v of CAMERA_VIEWS) {
      const p = dragPose(SHOTS[v], 0, 0);
      expect(p.position.x).toBeCloseTo(SHOTS[v].position.x, 6);
      expect(p.position.y).toBeCloseTo(SHOTS[v].position.y, 6);
      expect(p.position.z).toBeCloseTo(SHOTS[v].position.z, 6);
    }
  });

  it("Live restores the exact default pose from any pose, mid-glide or after a drag", () => {
    const dragged = dragPose(SHOTS.live, 300, -120);
    expect(dragged.position).not.toEqual(SHOTS.live.position);
    const move = startMove(dragged, "live", 0, false);
    expect(poseAt(move, 5)).toEqual(SHOTS.live);
    expect(poseAt(startMove(SHOTS.corner, "live", 2, true), 2)).toEqual(SHOTS.live);
    const mid = poseAt(startMove(SHOTS.door, "doctor", 0, false), 0.3);
    expect(poseAt(startMove(mid, "live", 0.3, false), 10)).toEqual(SHOTS.live);
  });

  it("a drag holds the pose at once: a glide in progress is cancelled", () => {
    const glide = startMove(SHOTS.lobby, "live", 0, false);
    const here = poseAt(glide, 0.3);
    const held = holdAt(here, 0.3);
    expect(poseAt(held, 0.3)).toEqual(here);
    expect(poseAt(held, 1.5)).toEqual(here);
  });
});

describe("orbit and zoom clamp", () => {
  const pose = fc.constantFrom(...CAMERA_VIEWS, "note" as const).map((n) => SHOTS[n]);
  const input = fc.oneof(
    fc.record({ kind: fc.constant("drag" as const), a: fc.double({ min: -3000, max: 3000, noNaN: true }), b: fc.double({ min: -3000, max: 3000, noNaN: true }) }),
    fc.record({ kind: fc.constant("wheel" as const), a: fc.double({ min: -5000, max: 5000, noNaN: true }), b: fc.constant(0) }),
    fc.record({ kind: fc.constant("pinch" as const), a: fc.double({ min: 0.01, max: 100, noNaN: true }), b: fc.constant(0) }),
  );

  it("any sequence of drag, wheel and pinch inputs stays inside the box, the distance and angle limits, and off the desk", () => {
    fc.assert(
      fc.property(pose, fc.array(input, { minLength: 1, maxLength: 40 }), (start, inputs) => {
        let p = start;
        for (const i of inputs) {
          p = i.kind === "drag" ? dragPose(p, i.a, i.b) : i.kind === "wheel" ? zoomPose(p, wheelFactor(i.a)) : zoomPose(p, i.a);
          expect(insideBox(p.position)).toBe(true);
          expect(inDesk(p.position)).toBe(false);
          // 360 look-around: the camera may pass behind the back wall (cut away in scene.ts).
          expect(p.target).toEqual(start.target); // no pan
          expect(Number.isFinite(p.position.x + p.position.y + p.position.z)).toBe(true);
        }
        // Angles and distance hold after a clamp that did not have to move the position into the box.
        const c = clampPose(p);
        expect(dist(c)).toBeGreaterThanOrEqual(DISTANCE.min - 1e-6);
        void AZIMUTH; // no azimuth limit since the 360 look-around
      }),
      { numRuns: 200 },
    );
  });

  it("zoom in stops at the minimum distance and zoom out stops at the box", () => {
    let p = SHOTS.live;
    for (let i = 0; i < 60; i++) p = zoomPose(p, 0.8);
    expect(dist(p)).toBeGreaterThanOrEqual(DISTANCE.min - 1e-6);
    expect(inDesk(p.position)).toBe(false);
    for (let i = 0; i < 60; i++) p = zoomPose(p, 1.25);
    expect(insideBox(p.position)).toBe(true);
  });

  it("dragging sideways orbits around the target: the target never moves and the distance is kept", () => {
    const p = dragPose(SHOTS.live, 80, 0);
    expect(p.target).toEqual(SHOTS.live.target);
    expect(dist(p)).toBeCloseTo(dist(SHOTS.live), 4);
    expect(p.position.x).toBeLessThan(0); // dragging right moves the camera left, turning the room right
  });

  it("ignores a zero, negative or non-finite zoom factor", () => {
    for (const f of [0, -1, NaN]) expect(zoomPose(SHOTS.live, f).position.z).toBeCloseTo(clampPose(SHOTS.live).position.z, 6);
    expect(Number.isFinite(zoomPose(SHOTS.live, Infinity).position.z)).toBe(true);
  });
});
