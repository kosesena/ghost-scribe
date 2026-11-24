// Scene driver for the crowd (design 12.16; Req 11.26). Turns the scheduler's member list into figures in the
// canvas. Visual only: it reads the scheduler and nothing else, so no patient data can reach it.
import * as THREE from "three";
import type { Crowd, CrowdMember } from "./crowd";
import { animal, CROWD_PALETTES, crowdPerson, poseAnimal, poseCrowdPerson, type AnimalFigure, type PersonFigure } from "./props";

type Figure = { kind: "person"; fig: PersonFigure } | { kind: "animal"; fig: AnimalFigure };

export interface CrowdDriver {
  readonly group: THREE.Group;
  /** Place and pose every figure from the scheduler's current list. */
  sync(): void;
  dispose(): void;
}

/** Palette from the digits of the id, so a person keeps their clothes for their whole visit. */
const paletteFor = (id: string) => CROWD_PALETTES[Number(id.slice(1)) % CROWD_PALETTES.length]!;

function freeGeometry(root: THREE.Object3D): void {
  root.traverse((o) => {
    if (o instanceof THREE.Mesh) o.geometry.dispose(); // materials are shared and freed with the scene
  });
}

export function createCrowdDriver(parent: THREE.Object3D, crowd: Crowd): CrowdDriver {
  const group = new THREE.Group();
  group.name = "crowd";
  parent.add(group);
  const figures = new Map<string, Figure>();

  const make = (m: CrowdMember): Figure => {
    if (m.kind === "person") return { kind: "person", fig: crowdPerson(paletteFor(m.id)) };
    return { kind: "animal", fig: animal(m.kind) };
  };

  return {
    group,
    sync() {
      const list = crowd.members();
      const seen = new Set<string>();
      for (const m of list) {
        seen.add(m.id);
        let f = figures.get(m.id);
        if (!f) {
          f = make(m);
          figures.set(m.id, f);
          group.add(f.fig.group);
        }
        const g = f.fig.group;
        g.position.set(m.position.x, m.position.y, m.position.z);
        g.rotation.y = m.heading;
        const seated = m.phase === "sitting";
        if (f.kind === "person") {
          poseCrowdPerson(f.fig, seated, m.moving, m.stride);
        } else {
          poseAnimal(f.fig, seated, m.moving, m.stride);
        }
      }
      for (const [id, f] of figures) {
        if (seen.has(id)) continue;
        group.remove(f.fig.group);
        freeGeometry(f.fig.group);
        figures.delete(id);
      }
    },
    dispose() {
      freeGeometry(group);
      group.removeFromParent();
      figures.clear();
    },
  };
}
