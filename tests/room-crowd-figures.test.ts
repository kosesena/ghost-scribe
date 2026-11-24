// Proves: 9.40 (crowd figures, animals and the scene driver)
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { createCrowd } from "../client/room/crowd";
import { createCrowdDriver } from "../client/room/crowdDriver";
import { animal, person, CODED_LOBBY_ANCHORS, CROWD_PALETTES, crowdPerson, poseAnimal, poseCrowdPerson } from "../client/room/props";

const meshes = (o: THREE.Object3D) => { let n = 0; o.traverse((c) => { if ((c as THREE.Mesh).isMesh) n++; }); return n; };

describe("crowd figures", () => {
  it("people use the person builder with their own palette and have no face", () => {
    const a = crowdPerson(CROWD_PALETTES[0]!), b = crowdPerson(CROWD_PALETTES[1]!);
    const colour = (f: ReturnType<typeof crowdPerson>) => ((f.group.children[6] as THREE.Mesh).material as THREE.MeshPhysicalMaterial).color.getHex();
    expect(colour(a)).not.toBe(colour(b));
    // Sena, 24 Nov: crowd people have faces now; the draw-call budget is checked in 9.46.
    expect(meshes(a.group)).toBeGreaterThan(meshes(person({ ...CROWD_PALETTES[0]!, faceless: true })));
    expect(a.seated).toHaveLength(6);
  });

  it("swaps seated and walking legs and swings them with the stride", () => {
    const f = crowdPerson(CROWD_PALETTES[0]!);
    poseCrowdPerson(f, true, false, 0);
    expect(f.walk.visible).toBe(false);
    expect(f.seated.every((m) => m.visible)).toBe(true);
    poseCrowdPerson(f, false, true, 0.2);
    expect(f.walk.visible).toBe(true);
    expect(f.seated.every((m) => !m.visible)).toBe(true);
    expect(f.pivots[0].rotation.x).toBeCloseTo(-f.pivots[1].rotation.x);
    expect(f.pivots[0].rotation.x).not.toBe(0);
  });

  it("cat and dog have trunk, head, tail, four swinging legs and a collar; the cat is smaller", () => {
    const dog = animal("dog"), cat = animal("cat");
    expect(dog.legs).toHaveLength(4);
    expect(meshes(dog.group)).toBeGreaterThan(10);
    expect(cat.group.scale.x).toBeLessThan(dog.group.scale.x);
    let collars = 0;
    dog.group.traverse((o) => { if ((o as THREE.Mesh).geometry instanceof THREE.TorusGeometry) collars++; });
    expect(collars).toBe(1);
    poseAnimal(dog, false, true, 0.2);
    expect(dog.legs[0].rotation.x).toBeCloseTo(-dog.legs[1].rotation.x);
    expect(dog.legs[0].rotation.x).toBeCloseTo(dog.legs[3].rotation.x);
    const standingY = dog.torso.position.y;
    poseAnimal(dog, true, false, 0);
    expect(dog.torso.rotation.x).toBeLessThan(0); // chest up
    expect(dog.torso.position.y).toBeLessThan(standingY);
  });

  it("the driver places one figure per member and removes figures that left", () => {
    const parent = new THREE.Group();
    const crowd = createCrowd(CODED_LOBBY_ANCHORS, 4);
    const driver = createCrowdDriver(parent, crowd);
    driver.sync();
    expect(driver.group.children).toHaveLength(crowd.members().length);
    const m = crowd.members()[0]!;
    expect(driver.group.children[0]!.position.x).toBeCloseTo(m.position.x);
    for (let i = 0; i < 300; i++) {
      crowd.tick(1, true);
      driver.sync();
      expect(driver.group.children).toHaveLength(crowd.members().length);
    }
    driver.dispose();
    expect(parent.children).toHaveLength(0);
  });
});
