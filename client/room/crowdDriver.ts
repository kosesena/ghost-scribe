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
  /** A walking person raises the right arm and waves until `until` (seconds, performance clock). */
  wave(id: string, until: number): void;
  dispose(): void;
}

/** Palette from the digits of the id, so a person keeps their clothes for their whole visit. */
const paletteFor = (id: string) => CROWD_PALETTES[Number(id.slice(1)) % CROWD_PALETTES.length]!;

function freeGeometry(root: THREE.Object3D): void {
  root.traverse((o) => {
    if (o instanceof THREE.Mesh) o.geometry.dispose(); // materials are shared and freed with the scene
  });
}

/** A small "…" speech bubble sprite (Claude Code: seated neighbours chat, Sena 24 Nov). */
function chatSprite(): THREE.Sprite {
  if (typeof document === "undefined") { const s0 = new THREE.Sprite(); s0.visible = false; return s0; } // node tests
  const c = document.createElement("canvas");
  c.width = 128; c.height = 80;
  const x = c.getContext("2d");
  if (x) {
    x.fillStyle = "rgba(255,255,255,0.95)";
    x.beginPath(); x.roundRect(8, 8, 112, 50, 22); x.fill();
    x.beginPath(); x.moveTo(40, 56); x.lineTo(30, 74); x.lineTo(56, 56); x.fill();
    x.fillStyle = "#6b6280";
    for (const cx of [44, 64, 84]) { x.beginPath(); x.arc(cx, 33, 6, 0, Math.PI * 2); x.fill(); }
  }
  const tex = new THREE.CanvasTexture(c);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  s.scale.set(0.36, 0.225, 1);
  s.visible = false;
  return s;
}
/** Some seated pairs chat, not all: a stable choice from the two ids. */
const chats = (a: string, b: string) => (Number(a.slice(1)) * 7 + Number(b.slice(1)) * 13) % 3 !== 0;

export function createCrowdDriver(parent: THREE.Object3D, crowd: Crowd): CrowdDriver {
  const bubbles = new Map<string, THREE.Sprite>();
  const waves = new Map<string, number>();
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
        const seated = m.phase === "sitting";
        // Seated people face the way the bench faces (Claude Code fix: the scheduler turned them toward the
        // path, so they sat backwards with their legs in the bench back). Pergola benches face the garden
        // (+z); the pool bench, further out, faces the pool (-z).
        g.rotation.y = seated && m.kind === "person" ? (m.position.z > 22 ? Math.PI : 0) : m.heading;
        const baseHeading = g.rotation.y;
        if (f.kind === "person") {
          poseCrowdPerson(f.fig, seated, m.moving, m.stride);
          // Waving back at a ghost (Sena 26 Nov: "people wave at the ghost when they say hi"): the right arm
          // swings up beside the head and rocks; the other arm keeps its walking swing.
          const arm = (g.userData.arms as { pivots: THREE.Group[] } | undefined)?.pivots[1];
          if (arm) {
            const t = performance.now() / 1000;
            const waving = !seated && (waves.get(m.id) ?? 0) > t;
            arm.rotation.z = waving ? 2.55 + Math.sin(t * 11) * 0.32 : 0;
            if (waving) arm.rotation.x = 0;
          }
          // Seated neighbours (within 2 m) may chat: they turn toward each other and take turns with "…".
          let bubble = bubbles.get(m.id);
          if (!bubble) { bubble = chatSprite(); bubble.position.set(0, 1.85, 0); g.add(bubble); bubbles.set(m.id, bubble); }
          bubble.visible = false;
          if (seated) {
            const partner = list.find((o) => o !== m && o.kind === "person" && o.phase === "sitting" && Math.hypot(o.position.x - m.position.x, o.position.z - m.position.z) < 2 && chats(...([m.id, o.id].sort() as [string, string])));
            if (partner) {
              const toward = Math.atan2(partner.position.x - m.position.x, partner.position.z - m.position.z);
              g.rotation.y = baseHeading + 0.35 * Math.atan2(Math.sin(toward - baseHeading), Math.cos(toward - baseHeading));
              const turn = Math.floor(performance.now() / 2600) % 2 === 0;
              bubble.visible = (m.id < partner.id) === turn;
            }
          }
        } else {
          poseAnimal(f.fig, seated, m.moving, m.stride);
        }
      }
      for (const [id, f] of figures) {
        if (seen.has(id)) continue;
        group.remove(f.fig.group);
        freeGeometry(f.fig.group);
        figures.delete(id);
        bubbles.get(id)?.material.map?.dispose();
        bubbles.delete(id);
        waves.delete(id);
      }
    },
    wave(id, until) {
      waves.set(id, until);
    },
    dispose() {
      freeGeometry(group);
      group.removeFromParent();
      figures.clear();
    },
  };
}
