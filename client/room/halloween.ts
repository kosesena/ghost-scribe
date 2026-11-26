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

/** Triangle flags in orange, purple and black on a cord, in one shallow swag. */
function bunting(x0: number, x1: number, by: number, h: number): THREE.Group {
  const g = new THREE.Group();
  const cols = [0xf28c28, 0x7c3aed, 0x1f1b24];
  const n = Math.round((x1 - x0) / 0.32);
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const p = at(x0 + (x1 - x0) * t, by, h - 0.22 * 4 * t * (1 - t));
    pts.push(p);
    if (i < n) {
      const sh = new THREE.Shape();
      sh.moveTo(-0.11, 0); sh.lineTo(0.11, 0); sh.lineTo(0, -0.22); sh.closePath();
      const f = new THREE.Mesh(new THREE.ShapeGeometry(sh), new THREE.MeshStandardMaterial({ color: cols[i % 3]!, roughness: 0.8, side: THREE.DoubleSide }));
      const t2 = (i + 0.5) / n;
      f.position.copy(at(x0 + (x1 - x0) * t2, by, h - 0.22 * 4 * t2 * (1 - t2)));
      g.add(f);
    }
  }
  g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0x3a2a1a })));
  return g;
}

/** A cobweb in a corner: radial threads and a spiral, a quarter circle in the plane facing +z. */
function cobweb(size: number): THREE.Group {
  const g = new THREE.Group();
  const m = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8 });
  const spokes = 5;
  for (let i = 0; i <= spokes; i++) {
    const a = -Math.PI / 2 + (i / spokes) * (Math.PI / 2);
    g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(Math.cos(a) * size, Math.sin(a) * size, 0)]), m));
  }
  for (let r = 1; r <= 4; r++) {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= spokes; i++) {
      const a = -Math.PI / 2 + (i / spokes) * (Math.PI / 2);
      const rr = (r / 4.5) * size * (i % 2 ? 0.92 : 1); // a little sag between the spokes
      pts.push(new THREE.Vector3(Math.cos(a) * rr, Math.sin(a) * rr, 0));
    }
    g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), m));
  }
  const spider = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), new THREE.MeshStandardMaterial({ color: 0x111111 }));
  spider.position.set(size * 0.35, -size * 0.45, 0.01);
  g.add(spider);
  return g;
}

/** A small iron lantern with a warm candle glow, for the edges of the path. */
function lantern(): THREE.Group {
  const g = new THREE.Group();
  const iron = new THREE.MeshStandardMaterial({ color: 0x1f1b24, roughness: 0.5, metalness: 0.4 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.03, 0.16), iron); base.position.y = 0.015;
  const roof = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.08, 4), iron); roof.position.y = 0.26; roof.rotation.y = Math.PI / 4;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.025, 0.006, 6, 12), iron); ring.position.y = 0.315;
  const glass = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.19, 0.12), new THREE.MeshBasicMaterial({ color: 0xffc46b, transparent: true, opacity: 0.85 }));
  glass.position.y = 0.125;
  g.add(base, glass, roof, ring);
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.2, 0.014), iron);
    bar.position.set(x * 0.065, 0.125, z * 0.065);
    g.add(bar);
  }
  return g;
}

/** A hay bale. */
function hayBale(): THREE.Mesh {
  const geo = new THREE.BoxGeometry(0.9, 0.42, 0.5, 6, 3, 3);
  const p = geo.attributes.position!;
  for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) * (1 + Math.sin(i * 12.9) * 0.015), p.getY(i), p.getZ(i) * (1 + Math.cos(i * 7.3) * 0.02));
  geo.computeVertexNormals();
  const b = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0xd9b45a, roughness: 1 }));
  b.position.y = 0.21;
  return b;
}

/** A bat: a small body and two jagged wings that flap. */
function bat(): THREE.Group {
  const g = new THREE.Group();
  const black = new THREE.MeshStandardMaterial({ color: 0x1b1622, roughness: 0.7, side: THREE.DoubleSide });
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), black); body.scale.set(1, 0.9, 1.4); g.add(body);
  for (const side of [-1, 1]) {
    const sh = new THREE.Shape();
    sh.moveTo(0, 0.03); sh.lineTo(0.18, 0.08); sh.lineTo(0.34, 0.02); sh.lineTo(0.28, -0.04); sh.lineTo(0.2, 0.0); sh.lineTo(0.13, -0.05); sh.lineTo(0.06, -0.02); sh.closePath();
    const w = new THREE.Mesh(new THREE.ShapeGeometry(sh), black);
    w.rotation.x = -Math.PI / 2;
    const pivot = new THREE.Group(); pivot.scale.x = side; pivot.add(w); g.add(pivot);
  }
  return g;
}

/** The pool's water (Sena: "this doesn't look like a pool"): a tiled blue basin inside the stone coping and
 * a turquoise surface just below its rim, with a pumpkin and a ring float bobbing on it. villa.blend: the
 * inner edge of the coping runs x -9.07 to -3.93, Blender y -10.27 to -7.73; coping top 0.34 m, floor 0.03 m. */
function pool(): { g: THREE.Group; floats: THREE.Object3D[] } {
  const g = new THREE.Group();
  const x0 = -9.07, x1 = -3.93, y0 = -10.27, y1 = -7.73, w = x1 - x0, d = y1 - y0;
  const c = at((x0 + x1) / 2, (y0 + y1) / 2, 0);
  const tile = new THREE.MeshStandardMaterial({ color: 0x5fb8d6, roughness: 0.4, side: THREE.BackSide });
  const basin = new THREE.Mesh(new THREE.BoxGeometry(w - 0.01, 0.3, d - 0.01), tile);
  basin.position.set(c.x, 0.035 + 0.15, c.z);
  g.add(basin);
  const water = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.02, d - 0.02), new THREE.MeshStandardMaterial({ color: 0x2bb3c8, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.82 }));
  water.rotation.x = -Math.PI / 2;
  water.position.set(c.x, 0.28, c.z);
  g.add(water);
  const ring = new THREE.Group();
  for (let i = 0; i < 8; i++) {
    const seg = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.08, 10, 6, Math.PI / 4), new THREE.MeshStandardMaterial({ color: i % 2 ? 0xffffff : 0xf28c28, roughness: 0.5 }));
    seg.rotation.z = (i * Math.PI) / 4;
    ring.add(seg);
  }
  ring.rotation.x = -Math.PI / 2;
  const ringAt = new THREE.Group(); ringAt.add(ring); ringAt.position.set(c.x - 1.2, 0.3, c.z + 0.3);
  const floater = pumpkin(0.16);
  floater.position.set(c.x + 1.3, 0.2, c.z - 0.25);
  g.add(ringAt, floater);
  return { g, floats: [ringAt, floater] };
}

export interface Halloween {
  group: THREE.Group;
  /** Bats circle the roof and flap; call each frame with seconds. */
  update(t: number): void;
}

const TABLE_H = 0.5;
/** A small round oak side table: top, a single post and a round foot. */
function gardenTable(): THREE.Group {
  const g = new THREE.Group();
  const oak = new THREE.MeshStandardMaterial({ color: 0xc8a06e, roughness: 0.6 });
  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.035, 28), oak);
  top.position.y = TABLE_H - 0.0175;
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, TABLE_H - 0.05, 12), oak);
  post.position.y = (TABLE_H - 0.05) / 2 + 0.02;
  const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.17, 0.02, 24), oak);
  foot.position.y = 0.01;
  g.add(top, post, foot);
  return g;
}

export function buildHalloween(): Halloween {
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
  // And outside (Sena: "outside too", then "a table, not on the bench"): a small round garden table in front
  // of the pergola bench, between the two seats at x 7.0 and 8.7 (villa.blend bench_1, bench_2), on the
  // pergola paving (0.06 m), with the bowl on top.
  const table = gardenTable();
  table.position.copy(at(7.85, -5.05, 0.06));
  g.add(table);
  const garden = candyBowl();
  garden.position.copy(at(7.85, -5.05, 0.06 + TABLE_H));
  garden.rotation.y = 0.5;
  g.add(garden);
  // A second table (Sena: "one more table") in the gap between the two pergola benches (x 6.0 to 6.4).
  const table2 = gardenTable();
  table2.position.copy(at(6.2, -5.05, 0.06));
  g.add(table2);
  const garden2 = candyBowl();
  garden2.position.copy(at(6.2, -5.05, 0.06 + TABLE_H));
  garden2.rotation.y = -0.8;
  g.add(garden2);
  const water = pool();
  g.add(water.g);
  // More of the day's mood (Sena: "the Halloween feel is still missing"), still restrained: flags along the
  // pergola's front beam, a cobweb in its corner, lanterns lining the path, a hay bale at the gate and a few
  // bats circling high over the roof.
  g.add(bunting(4.4, 9.6, -7.32, 2.74));
  const web = cobweb(0.5);
  web.position.copy(at(4.36, -7.36, 2.74));
  g.add(web);
  for (const by of [-12.8, -10.4, -8.0, -5.6, -3.2])
    for (const side of [-1, 1]) {
      const l = lantern();
      l.position.copy(at(side * 1.3, by, 0.005));
      g.add(l);
    }
  const bale = hayBale();
  const baleAt = new THREE.Group();
  baleAt.add(bale);
  const onTop = pumpkin(0.14);
  onTop.position.set(0.15, 0.42, 0);
  baleAt.add(onTop);
  baleAt.position.copy(at(-3.1, -13.3, 0));
  baleAt.rotation.y = 0.3;
  g.add(baleAt);
  const bats = [0, 1, 2, 3].map((i) => {
    const b = bat();
    g.add(b);
    return { b, r: 4.5 + i * 0.9, h: 5.6 + (i % 2) * 0.7, speed: 0.25 + i * 0.05, phase: i * 1.7 };
  });
  const centre = at(1, 7, 0);
  const update = (t: number) => {
    water.floats.forEach((f, i) => { f.position.y = (i ? 0.2 : 0.3) + Math.sin(t * 1.4 + i * 2) * 0.015; f.rotation.y = t * 0.05 * (i ? -1 : 1); });
    for (const k of bats) {
      const a = t * k.speed + k.phase;
      k.b.position.set(centre.x + Math.cos(a) * k.r, k.h + Math.sin(t * 1.7 + k.phase) * 0.25, centre.z + Math.sin(a) * k.r);
      k.b.rotation.y = -a; // nose along the circle
      const flap = Math.sin(t * 16 + k.phase) * 0.7;
      (k.b.children[1] as THREE.Object3D).rotation.z = flap;
      (k.b.children[2] as THREE.Object3D).rotation.z = flap;
    }
  };
  update(0);
  return { group: g, update };
}
