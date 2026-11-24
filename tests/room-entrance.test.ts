// Proves: 9.29 (patient entrance: timeline, door data, idle shows no patient, reduced motion seated, snap on end or discard)
import { describe, expect, it } from "vitest";
import { demoVisitAt } from "../client/room/demoVisit";
import { ENTRANCE, ENTRANCE_SECONDS, createEntrance, doorAngleAt, entranceAt } from "../client/room/entrance";
import { DOOR, ENTRANCE_PATH, PATIENT_SEAT_YAW, PEOPLE_Z, SEAT_X } from "../client/room/layout";
import { roomViewModel } from "../client/room/viewModel";

const model = (state: "idle" | "listening" | "ended") => {
  const d = demoVisitAt(state);
  return roomViewModel({ visit: d.visit, warnings: d.warnings });
};

describe("door data and path (layout.ts)", () => {
  it("puts the door in the right side wall near the front, with the path starting outside it", () => {
    expect(DOOR.wallX).toBeGreaterThan(3);
    expect(DOOR.centerZ).toBeGreaterThan(1);
    expect(DOOR.hinge.z - DOOR.centerZ).toBeCloseTo(DOOR.width / 2);
    expect(DOOR.swing).toBeGreaterThan(1);
    expect(DOOR.swing).toBeLessThan(Math.PI / 2);
    expect(ENTRANCE_PATH[0]!.x).toBeGreaterThan(DOOR.wallX);
    expect(ENTRANCE_PATH[0]!.z).toBeCloseTo(DOOR.centerZ);
    expect(ENTRANCE_PATH.at(-1)).toEqual({ x: SEAT_X, z: PEOPLE_Z });
  });
});

describe("entrance timeline", () => {
  it("takes 2 to 3 seconds", () => {
    expect(ENTRANCE_SECONDS).toBeGreaterThanOrEqual(2);
    expect(ENTRANCE_SECONDS).toBeLessThanOrEqual(3);
  });

  it("door pose at each stage: closed, opening, open while the patient passes, closing, closed", () => {
    expect(doorAngleAt(0)).toBe(0);
    expect(doorAngleAt(ENTRANCE.openEnd / 2)).toBeGreaterThan(0);
    expect(doorAngleAt(ENTRANCE.openEnd / 2)).toBeLessThan(DOOR.swing);
    expect(doorAngleAt(ENTRANCE.openEnd)).toBeCloseTo(DOOR.swing);
    expect(doorAngleAt((ENTRANCE.openEnd + ENTRANCE.closeStart) / 2)).toBeCloseTo(DOOR.swing);
    const mid = doorAngleAt((ENTRANCE.closeStart + ENTRANCE.closeEnd) / 2);
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(DOOR.swing);
    expect(doorAngleAt(ENTRANCE.closeEnd)).toBe(0);
    expect(doorAngleAt(ENTRANCE_SECONDS)).toBe(0);
    for (let t = 0; t <= ENTRANCE_SECONDS; t += 0.05) {
      const a = doorAngleAt(t);
      expect(a).toBeGreaterThanOrEqual(0);
      expect(a).toBeLessThanOrEqual(DOOR.swing + 1e-9);
    }
  });

  it("the door is closed again before the patient has finished sitting", () => {
    expect(ENTRANCE.closeEnd).toBeLessThan(ENTRANCE.sitEnd);
  });

  it("walks from the doorway to the seat, with swinging legs, then sits and ends seated", () => {
    expect(entranceAt(0).stage).toBe("opening");
    const w = entranceAt((ENTRANCE.walkStart + ENTRANCE.walkEnd) / 2);
    expect(w).toMatchObject({ stage: "walking", visible: true, sit: 0 });
    expect(w.stride).toBeGreaterThan(0);
    expect(w.x).toBeLessThan(DOOR.wallX);
    const start = entranceAt(ENTRANCE.walkStart);
    expect(start.x).toBeCloseTo(ENTRANCE_PATH[0]!.x);
    const sit = entranceAt((ENTRANCE.walkEnd + ENTRANCE.sitEnd) / 2);
    expect(sit.stage).toBe("sitting");
    expect(sit.sit).toBeGreaterThan(0);
    expect(sit.sit).toBeLessThan(1);
    const end = entranceAt(ENTRANCE.sitEnd);
    expect(end).toMatchObject({ stage: "seated", x: SEAT_X, z: PEOPLE_Z, sit: 1, door: 0, heading: PATIENT_SEAT_YAW });
  });
});

describe("entrance controller", () => {
  it("idle shows no patient", () => {
    const e = createEntrance();
    e.sync(model("idle").patient, 0, false);
    expect(e.sample(1)).toMatchObject({ stage: "absent", visible: false });
  });

  it("the visit state is entering at once on Begin, and the walk starts from the change from idle", () => {
    // The model follows the visit state with no wait for the walk, so no turn is delayed (Req 11.20).
    expect(model("listening").patient).toBe("entering");
    const e = createEntrance();
    e.sync(model("idle").patient, 0, false);
    e.sync(model("listening").patient, 10, false);
    expect(e.sample(10).stage).toBe("opening");
    expect(e.sample(10 + ENTRANCE_SECONDS / 2).stage).not.toBe("seated");
    e.sync(model("listening").patient, 11, false); // a new turn arrives mid-walk: no restart
    expect(e.sample(11).stage).toBe("walking");
    expect(e.sample(10 + ENTRANCE_SECONDS + 0.01).stage).toBe("seated");
    e.sync(model("listening").patient, 20, false); // later models do not replay the walk
    expect(e.sample(20).stage).toBe("seated");
  });

  it("reduced motion places the patient seated with the door closed", () => {
    const e = createEntrance();
    e.sync("absent", 0, true);
    e.sync("entering", 1, true);
    expect(e.sample(1)).toMatchObject({ stage: "seated", visible: true, door: 0 });
    expect(e.sample(1.5)).toMatchObject({ stage: "seated", door: 0 });
  });

  it("a first sync in the middle of a visit (a view switch) shows the patient seated, not walking in again", () => {
    const e = createEntrance();
    e.sync("entering", 5, false);
    expect(e.sample(5.2).stage).toBe("seated");
  });

  it("snaps to the model when the visit ends or is discarded mid-walk", () => {
    const ended = createEntrance();
    ended.sync("absent", 0, false);
    ended.sync("entering", 1, false);
    expect(ended.sample(1.8).stage).toBe("walking");
    ended.sync(model("ended").patient, 1.8, false);
    expect(ended.sample(1.8)).toMatchObject({ stage: "seated", door: 0 });

    const discarded = createEntrance();
    discarded.sync("absent", 0, false);
    discarded.sync("entering", 1, false);
    discarded.sync(model("idle").patient, 1.8, false);
    expect(discarded.sample(1.8)).toMatchObject({ stage: "absent", visible: false, door: 0 });
    expect(discarded.sample(5)).toMatchObject({ stage: "absent" });
  });
});
