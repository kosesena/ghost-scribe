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

/** A soft radial glow texture, shared by every bollard (white centre fading to nothing). */
let glowTex: THREE.Texture | undefined;
function glowTexture(): THREE.Texture | undefined {
  if (glowTex || typeof document === "undefined") return glowTex;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const x = c.getContext("2d");
  if (!x) return undefined;
  const gr = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, "rgba(255,236,190,1)");
  gr.addColorStop(0.35, "rgba(255,226,170,0.55)");
  gr.addColorStop(1, "rgba(255,220,160,0)");
  x.fillStyle = gr;
  x.fillRect(0, 0, 128, 128);
  glowTex = new THREE.CanvasTexture(c);
  return glowTex;
}

/** A slim white garden bollard (Sena: "a more elegant white light instead of the lanterns"), visibly lit
 * (Sena: "the lights don't look on"): a warm glowing band under the cap, a halo around it and a soft pool of
 * light on the ground. */
function bollard(): THREE.Group {
  const g = new THREE.Group();
  const white = new THREE.MeshStandardMaterial({ color: 0xf4f2ee, roughness: 0.35 });
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.045, 0.4, 20), white);
  post.position.y = 0.2;
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.07, 20), new THREE.MeshBasicMaterial({ color: 0xffd98a }));
  band.position.y = 0.435;
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.025, 20), white);
  cap.position.y = 0.4825;
  g.add(post, band, cap);
  const tex = glowTexture();
  if (tex) {
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.9 }));
    halo.scale.set(0.42, 0.42, 1);
    halo.position.y = 0.435;
    const pool = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.55 }));
    pool.rotation.x = -Math.PI / 2;
    pool.position.y = 0.012;
    g.add(halo, pool);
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

/** The garden water feature (Sena: "this doesn't look like a pool", then "make it a waterfall show, no
 * clinic has a flat pool"): a dark slate wall along the pool's house side with a sheet of water falling from
 * its lip into a turquoise basin, foam and widening ripples where it lands, and a pumpkin bobbing on the
 * surface. villa.blend: the coping's inner edge runs x -9.07 to -3.93, Blender y -10.27 to -7.73; the pool's
 * stone is a solid slab with its top at 0.345 m, so the water lies on it. The pool bench faces the fall. */
function pool(): { g: THREE.Group; update(t: number): void } {
  const g = new THREE.Group();
  const x0 = -9.07, x1 = -3.93, y0 = -10.27, y1 = -7.73, w = x1 - x0, d = y1 - y0;
  const c = at((x0 + x1) / 2, (y0 + y1) / 2, 0);
  const WATER = 0.352;
  const water = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.02, d - 0.02), new THREE.MeshStandardMaterial({ color: 0x1fa5c4, roughness: 0.1, metalness: 0.15 }));
  water.rotation.x = -Math.PI / 2;
  water.position.set(c.x, WATER, c.z);
  g.add(water);
  // The wall and its overhanging lip, standing on the back coping.
  const front = VILLA_Z(y1) + 0.02; // the wall's face, toward the bench and the gate (+z)
  const top = 2.2, wallW = 4.2;
  const slate = new THREE.MeshStandardMaterial({ color: 0x484e55, roughness: 0.85 });
  const wall = new THREE.Mesh(new THREE.BoxGeometry(wallW, top - 0.345, 0.3), slate);
  wall.position.set(c.x, (top + 0.345) / 2, front - 0.15);
  const lip = new THREE.Mesh(new THREE.BoxGeometry(wallW + 0.2, 0.06, 0.42), new THREE.MeshStandardMaterial({ color: 0x3a3f45, roughness: 0.6 }));
  lip.position.set(c.x, top + 0.03, front - 0.15 + 0.06);
  g.add(wall, lip);
  // The falling sheet: vertical streaks on a canvas, scrolled downward every frame.
  let sheetTex: THREE.CanvasTexture | undefined;
  if (typeof document !== "undefined") {
    const cv = document.createElement("canvas");
    cv.width = 128; cv.height = 256;
    const x = cv.getContext("2d");
    if (x) {
      x.fillStyle = "rgba(170,225,240,0.55)";
      x.fillRect(0, 0, 128, 256);
      for (let i = 0; i < 70; i++) {
        const sx = (i * 53) % 128, len = 40 + ((i * 37) % 120), sy = (i * 91) % 256;
        x.fillStyle = `rgba(255,255,255,${0.35 + ((i * 13) % 50) / 100})`;
        x.fillRect(sx, sy, 2 + (i % 3), len);
        x.fillRect(sx, sy - 256, 2 + (i % 3), len); // wraps, so the scroll is seamless
      }
      sheetTex = new THREE.CanvasTexture(cv);
      sheetTex.wrapS = sheetTex.wrapT = THREE.RepeatWrapping;
      sheetTex.repeat.set(5, 1.5);
    }
  }
  const fallH = top - WATER;
  const sheet = new THREE.Mesh(
    new THREE.PlaneGeometry(wallW - 0.3, fallH),
    new THREE.MeshBasicMaterial({ color: 0xd9f3fa, map: sheetTex ?? null, transparent: true, opacity: 0.88, depthWrite: false, side: THREE.DoubleSide }),
  );
  sheet.position.set(c.x, WATER + fallH / 2, front + 0.07);
  sheet.rotation.x = -0.05; // leaves the lip and falls slightly away from the wall
  g.add(sheet);
  // Foam where the sheet lands, and ripples spreading from it.
  const foam = new THREE.Mesh(new THREE.PlaneGeometry(wallW - 0.1, 0.45), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, depthWrite: false }));
  foam.rotation.x = -Math.PI / 2;
  foam.position.set(c.x, WATER + 0.004, front + 0.25);
  g.add(foam);
  const ripples = [0, 1, 2].map((i) => {
    const r = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.0, 48, 1, 0, Math.PI), new THREE.MeshBasicMaterial({ color: 0xe6fbff, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide }));
    r.rotation.x = -Math.PI / 2;
    r.position.set(c.x + (i - 1) * 1.2, WATER + 0.003, front + 0.2);
    g.add(r);
    return r;
  });
  const floater = pumpkin(0.16);
  floater.position.set(c.x + 1.6, 0.28, c.z + 0.55);
  g.add(floater);
  const update = (t: number) => {
    if (sheetTex) sheetTex.offset.y = (t * 0.9) % 1; // the streaks run downward
    (foam.material as THREE.MeshBasicMaterial).opacity = 0.6 + Math.sin(t * 5) * 0.12;
    ripples.forEach((r, i) => {
      const k = ((t * 0.35 + i / 3) % 1);
      r.scale.setScalar(0.25 + k * 0.9);
      (r.material as THREE.MeshBasicMaterial).opacity = 0.55 * (1 - k);
    });
    floater.position.y = 0.28 + Math.sin(t * 1.4) * 0.015;
    floater.rotation.y = t * 0.05;
  };
  update(0);
  return { g, update };
}

export interface Halloween {
  group: THREE.Group;
  /** The waterfall runs and the pumpkin bobs; call each frame with seconds. */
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
  // pergola's front beam, a cobweb in its corner, white bollard lights lining the path, and a hay bale at the gate. (Bats
  // were tried and dropped: Sena did not want them.)
  g.add(bunting(4.4, 9.6, -7.32, 2.74));
  const web = cobweb(0.5);
  web.position.copy(at(4.36, -7.36, 2.74));
  g.add(web);
  for (const by of [-12.8, -10.4, -8.0, -5.6, -3.2])
    for (const side of [-1, 1]) {
      const l = bollard();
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
  const update = (t: number) => {
    water.update(t);
  };
  update(0);
  return { group: g, update };
}
