// Halloween clinic day (Claude Code, Sena 26 Nov: "Halloween decorations outside the clinic, not overdone" and
// "leave candies where the patients sit so they can eat"). Visual only, built in code: two carved pumpkins
// beside the front door, a short string of orange and purple lights under the entrance canopy, small pumpkins
// at the gate, and a pumpkin bowl of wrapped candies on the reception coffee table. Positions are villa.blend
// coordinates (x, Blender y, height), mapped with VILLA_Z like the rest of the scene.
import * as THREE from "three";
import { VILLA_Z } from "./shots";

const ORANGE = 0xf28c28;
const at = (x: number, by: number, h: number) => new THREE.Vector3(x, h, VILLA_Z(by));

/** A ribbed pumpkin: a squashed sphere pushed out in eight lobes, with a green stem. */
function pumpkin(r: number, color = ORANGE): THREE.Group {
  const g = new THREE.Group();
  const geo = new THREE.SphereGeometry(r, 28, 18);
  const p = geo.attributes.position!;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 1 + 0.07 * Math.cos(Math.atan2(z, x) * 8);
    p.setXYZ(i, x * k, y * 0.78, z * k);
  }
  geo.computeVertexNormals();
  const body = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, roughness: 0.6 }));
  body.position.y = r * 0.78;
  g.add(body);
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.08, r * 0.12, r * 0.35, 8), new THREE.MeshStandardMaterial({ color: 0x4d6b2f, roughness: 0.8 }));
  stem.position.y = r * 1.6;
  stem.rotation.z = 0.25;
  g.add(stem);
  return g;
}

/** A carved pumpkin: triangle eyes and a zigzag smile that glow warm yellow, facing +z (toward the gate). */
function jackOLantern(r: number): THREE.Group {
  const g = pumpkin(r);
  const glow = new THREE.MeshBasicMaterial({ color: 0x3b1d0a, side: THREE.DoubleSide }); // dark carving: reads in daylight (Sena: the yellow faded into the orange)
  const face = new THREE.Group();
  face.position.set(0, r * 0.82, r * 1.09); // just in front of the lobe at +z (radius 1.07 r)
  const tri = (cx: number, cy: number, s: number) => {
    const sh = new THREE.Shape();
    sh.moveTo(cx - s, cy - s * 0.6); sh.lineTo(cx + s, cy - s * 0.6); sh.lineTo(cx, cy + s * 0.8); sh.closePath();
    return sh;
  };
  const smile = new THREE.Shape();
  const w = r * 0.5, y0 = -r * 0.22;
  smile.moveTo(-w, y0);
  for (let i = 1; i <= 6; i++) smile.lineTo(-w + (i * 2 * w) / 6, y0 + (i % 2 ? -r * 0.12 : -r * 0.04));
  smile.lineTo(w * 0.8, y0 - r * 0.22); smile.lineTo(-w * 0.8, y0 - r * 0.22); smile.closePath();
  for (const sh of [tri(-r * 0.3, r * 0.12, r * 0.14), tri(r * 0.3, r * 0.12, r * 0.14), smile]) face.add(new THREE.Mesh(new THREE.ShapeGeometry(sh), glow));
  g.add(face);
  return g;
}

/** Lights hanging in shallow swags under the canopy's front edge, orange and purple in turn. */
function lightString(x0: number, x1: number, by: number, h: number): THREE.Group {
  const g = new THREE.Group();
  const swags = 3, perSwag = 7, sag = 0.16;
  const pts: THREE.Vector3[] = [];
  const bulbGeo = new THREE.SphereGeometry(0.035, 10, 8);
  const mats = [new THREE.MeshBasicMaterial({ color: 0xff9a2e }), new THREE.MeshBasicMaterial({ color: 0xb46cff })];
  const span = (x1 - x0) / swags;
  for (let s = 0; s < swags; s++)
    for (let i = 0; i <= perSwag * 2; i++) {
      const t = i / (perSwag * 2);
      const p = at(x0 + span * (s + t), by, h - sag * 4 * t * (1 - t));
      pts.push(p);
      if (i % 2 === 1) {
        const b = new THREE.Mesh(bulbGeo, mats[(s * perSwag + (i - 1) / 2) % 2]!);
        b.position.copy(p).setY(p.y - 0.04);
        g.add(b);
      }
    }
  g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0x2b2b2b })));
  return g;
}

/** A pumpkin-shaped bowl heaped with wrapped sweets and two lollipops. */
function candyBowl(): THREE.Group {
  const g = new THREE.Group();
  const bowl = new THREE.Mesh(
    new THREE.SphereGeometry(0.13, 24, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: ORANGE, roughness: 0.5, side: THREE.DoubleSide }),
  );
  bowl.position.y = 0.11;
  bowl.scale.y = 0.8;
  g.add(bowl);
  const colors = [0xe11d48, 0x8b5cf6, 0xfacc15, 0x22c55e, 0xf97316, 0x0ea5e9, 0xffffff];
  const wrapGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.05, 10);
  const twistGeo = new THREE.ConeGeometry(0.02, 0.025, 8);
  const sweet = (x: number, y: number, z: number, c: number, rot: number) => {
    const m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.35 });
    const s = new THREE.Group();
    const body = new THREE.Mesh(wrapGeo, m); body.rotation.z = Math.PI / 2; s.add(body);
    for (const side of [-1, 1]) {
      const tw = new THREE.Mesh(twistGeo, m); tw.rotation.z = side * Math.PI / 2; tw.position.x = side * 0.035; s.add(tw);
    }
    s.position.set(x, y, z);
    s.rotation.y = rot;
    return s;
  };
  // A small heap: a ring and a few on top, inside the rim; two have rolled out onto the table.
  let n = 0;
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    g.add(sweet(Math.cos(a) * 0.065, 0.115, Math.sin(a) * 0.065, colors[n++ % colors.length]!, a + 0.6));
  }
  for (let i = 0; i < 3; i++) g.add(sweet(Math.cos(i * 2.1) * 0.025, 0.155, Math.sin(i * 2.1) * 0.025, colors[n++ % colors.length]!, i));
  g.add(sweet(0.2, 0.022, 0.05, 0xe11d48, 0.9), sweet(0.17, 0.022, -0.1, 0x8b5cf6, -0.4));
  for (const [c, tilt] of [[0xff4fa3, 0.25], [0x34d399, -0.3]] as const) {
    const pop = new THREE.Group();
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.2, 6), new THREE.MeshStandardMaterial({ color: 0xf5f5f4 }));
    stick.position.y = 0.1; pop.add(stick);
    const head = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.015, 20), new THREE.MeshStandardMaterial({ color: c, roughness: 0.3 }));
    head.rotation.x = Math.PI / 2; head.position.y = 0.21; pop.add(head);
    pop.position.set(tilt * 0.12, 0.08, 0);
    pop.rotation.z = tilt;
    g.add(pop);
  }
  return g;
}

export function buildHalloween(): THREE.Group {
  const g = new THREE.Group();
  g.name = "halloween";
  // Beside the potted plants at the front door, a little toward the path, turned to greet visitors.
  for (const [x, r, turn] of [[-2.15, 0.2, 0.25], [2.15, 0.17, -0.25]] as const) {
    const j = jackOLantern(r);
    j.position.copy(at(x, -1.0, 0.06)); // on the front terrace, 6 cm above the lawn (villa.blend V_Stone)
    j.rotation.y = turn;
    g.add(j);
  }
  const small = pumpkin(0.1, 0xf6a13c);
  small.position.copy(at(-2.45, -1.25, 0.06));
  g.add(small);
  g.add(lightString(-2.0, 2.0, -2.08, 3.0));
  // At the gate: a pair of pumpkins inside each cypress.
  for (const side of [-1, 1]) {
    const a = pumpkin(0.16); a.position.copy(at(side * 1.85, -13.7, 0.01)); a.rotation.y = side; g.add(a);
    const b = pumpkin(0.1, 0xf6a13c); b.position.copy(at(side * 1.6, -13.45, 0.01)); g.add(b);
  }
  // Sweets on the reception coffee table in front of the armchairs (top at 0.44 m).
  const bowl = candyBowl();
  bowl.position.copy(at(2.1, 2.0, 0.44));
  g.add(bowl);
  // And outside (Sena: "outside too"): on the pergola bench between the two garden seats (villa.blend
  // bench_1 and bench_2 at x 7.0 and 8.7, seat top 0.49 m), so the people waiting there can share it.
  const garden = candyBowl();
  garden.position.copy(at(7.85, -4.65, 0.49));
  garden.rotation.y = 0.5;
  g.add(garden);
  return g;
}
