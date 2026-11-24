// Patient portrait (design 12.14; Req 11.22, 11.1). Renders the patient figure off-screen to a 256 x 256
// PNG data URL with a fixed head-and-shoulders camera. The figure is built here with its own geometry and
// materials (a copy of the room figure's code, via person()), so it exists before the walk plays and is
// never the animated one. Its look comes from code only: skin tone, hair colour and hair shape are chosen
// from the patient id. No image file, photo or network request is involved. Cached per patient id.
import * as THREE from "three";
import { person } from "./props";

export const PORTRAIT_SIZE = 256;

/** The slice of a renderer the portrait needs. A test passes a mock. */
export interface PortraitRenderer {
  render(scene: THREE.Scene, camera: THREE.Camera): void;
  toDataURL(): string;
  dispose(): void;
}

/** Real renderer: a small canvas of its own, freed after each portrait. */
export function createWebGLPortraitRenderer(): PortraitRenderer {
  const canvas = document.createElement("canvas");
  canvas.width = PORTRAIT_SIZE;
  canvas.height = PORTRAIT_SIZE;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(PORTRAIT_SIZE, PORTRAIT_SIZE, false);
  renderer.setClearColor(0xe3ece8, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  return {
    render: (scene, camera) => renderer.render(scene, camera),
    toDataURL: () => canvas.toDataURL("image/png"),
    dispose: () => renderer.dispose(),
  };
}

const SKIN = [0xf1c9a5, 0xe2b48f, 0xc98f66, 0x9a6a47, 0x6f4a31] as const;
const HAIR = [0x2b211b, 0x4a3a2e, 0x7a5a3a, 0xb98f5b, 0x9c968f, 0xd9d6cf] as const;
const TOPS = [0xc08b5c, 0x5f8f9a, 0x8a9f6a, 0xb86f6f] as const;
const HAIR_SHAPES = ["short", "bun", "long"] as const;
export type HairShape = (typeof HAIR_SHAPES)[number];

export interface PortraitLook {
  skin: number;
  hair: number;
  top: number;
  shape: HairShape;
}

/** A stable 32-bit hash of the id (FNV-1a). */
function hash(id: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  // Final mix so nearby ids spread over all the bits.
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

/** The look for a patient id: the same id always gives the same look. */
export function lookFor(id: string): PortraitLook {
  const h = hash(id);
  return {
    skin: SKIN[h % SKIN.length]!,
    hair: HAIR[(h >>> 3) % HAIR.length]!,
    top: TOPS[(h >>> 7) % TOPS.length]!,
    shape: HAIR_SHAPES[(h >>> 11) % HAIR_SHAPES.length]!,
  };
}

const SKIN_BASE = 0xe2b48f;

/** The figure for the portrait, with its own geometry and materials, coloured from `look`. */
function buildFigure(look: PortraitLook): THREE.Group {
  const g = person({ top: look.top, trousers: 0x3e4b5e, hair: look.hair });
  // person() shares cached materials: swap in copies so recolouring and disposing touch only this figure.
  g.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || !(o.material instanceof THREE.MeshStandardMaterial)) return;
    const m = o.material.clone();
    if (m.color.getHex() === SKIN_BASE) m.color.setHex(look.skin);
    o.material = m;
  });
  const hairM = new THREE.MeshStandardMaterial({ color: look.hair, roughness: 0.85 });
  const extra = (geo: THREE.BufferGeometry, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(geo, hairM);
    mesh.position.set(x, y, z);
    g.add(mesh);
    return mesh;
  };
  if (look.shape === "bun") extra(new THREE.SphereGeometry(0.06, 16, 12), 0, 1.58, -0.08);
  if (look.shape === "long") {
    const back = extra(new THREE.CapsuleGeometry(0.12, 0.2, 4, 12), 0, 1.3, -0.08);
    back.scale.set(1.15, 1, 0.55);
  }
  return g;
}

/** Fixed head-and-shoulders camera: in front of the face, 0.9 m away, centred just below the eyes. */
function portraitCamera(): THREE.PerspectiveCamera {
  const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 10);
  cam.position.set(0, 1.4, 1.0);
  cam.lookAt(0, 1.37, 0);
  cam.updateMatrixWorld(true);
  return cam;
}

function freeTree(root: THREE.Object3D): void {
  root.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    }
  });
}

export interface PortraitMaker {
  /** The PNG data URL for this patient, or undefined if the render failed (the card then shows text only). */
  portraitFor(patientId: string): string | undefined;
}

export function createPortraitMaker(makeRenderer: () => PortraitRenderer = createWebGLPortraitRenderer): PortraitMaker {
  const cache = new Map<string, string>();
  return {
    portraitFor(patientId) {
      const hit = cache.get(patientId);
      if (hit) return hit;
      let renderer: PortraitRenderer | undefined;
      let figure: THREE.Group | undefined;
      try {
        renderer = makeRenderer();
        const scene = new THREE.Scene();
        scene.add(new THREE.HemisphereLight(0xfff3e2, 0xb89f80, 1.6));
        const key = new THREE.DirectionalLight(0xffdcb0, 1.6);
        key.position.set(-1, 2.2, 2);
        scene.add(key);
        figure = buildFigure(lookFor(patientId));
        scene.add(figure);
        renderer.render(scene, portraitCamera());
        const url = renderer.toDataURL();
        if (!url.startsWith("data:image/")) return undefined;
        cache.set(patientId, url);
        return url;
      } catch {
        return undefined;
      } finally {
        if (figure) freeTree(figure);
        try {
          renderer?.dispose();
        } catch {
          /* nothing to free */
        }
      }
    },
  };
}
