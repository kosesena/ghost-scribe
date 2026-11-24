// Proves: 9.39 (crowd scheduler) and the placement half of 9.40 (figures sit on the anchors)
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { CROWD, createCrowd, distanceToNetwork, type AnchorTable } from "../client/room/crowd";
import { CODED_LOBBY_ANCHORS } from "../client/room/props";

const P = (x: number, z: number) => ({ x, y: 0, z });
/** Shaped like villa.glb: a branch to the benches and a trunk to the door. */
const VILLA: AnchorTable = {
  gate: P(0, 13.6),
  path: [P(0, 12.2), P(0, 9.5), P(0.8, 7), P(3.2, 5.2), P(4.6, 4.2), P(0, 3), P(0, -0.4)],
  benches: [{ position: P(4.3, 2.15), facing: 0 }, { position: P(6, 2.15), facing: 0 }, { position: P(7.7, 2.15), facing: 0 }, { position: P(-6, 8.4), facing: 1 }],
  pets: [P(5, 3.9), P(7.6, 3.9), P(-5.2, 9)],
  door: P(0, -1.2),
};
const TABLES = [CODED_LOBBY_ANCHORS, VILLA];

const run = (t: AnchorTable, seed: number, steps: { dt: number; idle: boolean }[]) => {
  const c = createCrowd(t, seed);
  for (const s of steps) c.tick(s.dt, s.idle);
  return c;
};
const steps = fc.array(fc.record({ dt: fc.double({ min: 0, max: 15, noNaN: true }), idle: fc.boolean() }), { maxLength: 60 });

describe("crowd scheduler", () => {
  it("starts with two seated people and one pet", () => {
    for (const t of TABLES) {
      const m = createCrowd(t, 1).members();
      expect(m.filter((x) => x.kind === "person" && x.phase === "sitting")).toHaveLength(2);
      expect(m.filter((x) => x.kind !== "person")).toHaveLength(1);
    }
  });

  it("never exceeds 4 people and 4 animals, and every member stays on the path network", () => {
    fc.assert(
      fc.property(fc.integer(), fc.integer({ min: 0, max: 1 }), steps, (seed, ti, st) => {
        const t = TABLES[ti]!;
        const c = createCrowd(t, seed);
        for (const s of st) {
          c.tick(s.dt, true);
          const m = c.members();
          expect(m.filter((x) => x.kind === "person").length).toBeLessThanOrEqual(CROWD.maxPeople);
          expect(m.filter((x) => x.kind !== "person").length).toBeLessThanOrEqual(CROWD.maxAnimals);
          for (const x of m) expect(distanceToNetwork(t, x.position)).toBeLessThan(1e-6);
        }
      }),
      { numRuns: 60 },
    );
  });

  it("a pet exists only while its owner is here, or was called away", () => {
    fc.assert(
      fc.property(fc.integer(), fc.integer({ min: 0, max: 1 }), fc.integer({ min: 0, max: 40 }), (seed, ti, n) => {
        const c = createCrowd(TABLES[ti]!, seed);
        let called: string | null = null;
        for (let i = 0; i < 80; i++) {
          c.tick(3, true);
          if (i === n) called = c.begin();
          const m = c.members();
          const ids = new Set(m.map((x) => x.id));
          for (const pet of m.filter((x) => x.kind !== "person")) {
            expect(pet.owner).toBeDefined();
            expect(ids.has(pet.owner!) || pet.owner === called).toBe(true);
            const owner = m.find((x) => x.id === pet.owner);
            if (owner) expect(["arriving", "walking", "sitting", "leaving", "called"]).toContain(owner.phase);
          }
        }
      }),
      { numRuns: 60 },
    );
  });

  it("the same seed gives the same list", () => {
    fc.assert(
      fc.property(fc.integer(), steps, (seed, st) => {
        expect(run(VILLA, seed, st).members()).toEqual(run(VILLA, seed, st).members());
      }),
      { numRuns: 40 },
    );
  });

  it("does not spawn outside idle", () => {
    fc.assert(
      fc.property(fc.integer(), (seed) => {
        const c = createCrowd(VILLA, seed);
        const before = new Set(c.members().map((m) => m.id));
        for (let i = 0; i < 100; i++) c.tick(2, false);
        for (const m of c.members()) expect(before.has(m.id)).toBe(true);
      }),
      { numRuns: 30 },
    );
  });

  it("brings new people over time while idle, one in about 3 with a pet", () => {
    const c = createCrowd(VILLA, 3);
    const seen = new Set<string>();
    for (let i = 0; i < 2000; i++) {
      c.tick(1, true);
      for (const m of c.members()) seen.add(m.id);
    }
    const people = [...seen].filter((id) => id.startsWith("p")).length;
    const pets = seen.size - people;
    expect(people).toBeGreaterThan(40);
    expect(pets).toBeGreaterThan(people * 0.15);
    expect(pets).toBeLessThan(people * 0.6);
  });

  it("sits for 25 to 60 s then leaves through the gate", () => {
    const c = createCrowd(CODED_LOBBY_ANCHORS, 9);
    const first = c.members().find((m) => m.kind === "person")!.id;
    let t = 0;
    while (c.members().some((m) => m.id === first) && t < 400) {
      c.tick(0.5, false);
      t += 0.5;
    }
    expect(t).toBeLessThan(400);
    expect(t).toBeLessThanOrEqual(60 + 20); // started up to 20 s into the sit, plus the walk back
  });

  it("Begin stops spawning and calls the person who has sat longest; the pet stays", () => {
    const c = createCrowd(VILLA, 11);
    const owner = c.members().find((m) => m.kind !== "person")!.owner!;
    c.tick(5, true);
    const sitting = c.members().filter((m) => m.kind === "person" && m.phase === "sitting");
    const id = c.begin();
    expect(id).not.toBeNull();
    expect(sitting.map((m) => m.id)).toContain(id);
    expect(c.members().find((m) => m.id === id)?.phase).toBe("called");
    const known = new Set(c.members().map((m) => m.id));
    for (let i = 0; i < 100; i++) c.tick(1, true);
    for (const m of c.members()) expect(known.has(m.id)).toBe(true); // nobody new
    expect(c.members().some((m) => m.id === id)).toBe(false);
    if (id === owner) expect(c.members().some((m) => m.owner === owner && m.phase === "sitting")).toBe(true);
  });

  it("the called person stands for 0.5 s, walks to the door in 1.5 s and vanishes", () => {
    const c = createCrowd(VILLA, 2);
    const id = c.begin()!;
    c.tick(0.4, true);
    const standing = c.members().find((m) => m.id === id)!;
    expect(standing.moving).toBe(false);
    c.tick(0.5, true);
    expect(c.members().find((m) => m.id === id)!.moving).toBe(true);
    c.tick(0.7, true);
    expect(c.members().find((m) => m.id === id)).toBeDefined(); // 1.6 s in: still 0.4 s to go
    c.tick(0.5, true);
    expect(c.members().find((m) => m.id === id)).toBeUndefined();
  });

  it("Begin with nobody seated returns null", () => {
    const c = createCrowd(VILLA, 4);
    c.begin();
    c.begin();
    c.tick(0.2, true);
    for (let i = 0; i < 200; i++) c.tick(1, false);
    expect(c.begin()).toBeNull();
  });

  it("reduced motion: fixed arrangement, no ticks, the called person is removed at once", () => {
    const c = createCrowd(VILLA, 8, { reduced: true });
    const before = c.members();
    c.tick(500, true);
    expect(c.members()).toEqual(before);
    const id = c.begin()!;
    expect(c.members().some((m) => m.id === id)).toBe(false);
    expect(c.members().filter((m) => m.kind !== "person")).toHaveLength(1);
  });

  it("reset returns to the starting arrangement and spawns again", () => {
    const c = createCrowd(VILLA, 5);
    c.begin();
    c.reset();
    expect(c.members().filter((m) => m.phase === "sitting")).toHaveLength(3);
    const ids = new Set(c.members().map((m) => m.id));
    c.tick(20, true);
    expect(c.members().some((m) => !ids.has(m.id))).toBe(true);
  });

  it("snaps members to the matching spots of a new table", () => {
    fc.assert(
      fc.property(fc.integer(), fc.integer({ min: 0, max: 30 }), (seed, n) => {
        const c = createCrowd(CODED_LOBBY_ANCHORS, seed);
        for (let i = 0; i < n; i++) c.tick(1, true);
        c.retarget(VILLA);
        for (const m of c.members()) {
          expect(distanceToNetwork(VILLA, m.position)).toBeLessThan(1e-6);
          if (m.phase === "sitting") {
            const spots = m.kind === "person" ? VILLA.benches.map((b) => b.position) : VILLA.pets;
            expect(spots.some((s) => Math.hypot(s.x - m.position.x, s.z - m.position.z) < 1e-6)).toBe(true);
          }
        }
        c.tick(30, true); // keeps running on the new table
        for (const m of c.members()) expect(distanceToNetwork(VILLA, m.position)).toBeLessThan(1e-6);
      }),
      { numRuns: 40 },
    );
  });

  it("holds no patient data: members carry only ids, kinds and poses", () => {
    const m = createCrowd(VILLA, 1).members()[0]!;
    expect(Object.keys(m).sort()).toEqual(["heading", "id", "kind", "moving", "phase", "position", "stride"]);
  });
});
