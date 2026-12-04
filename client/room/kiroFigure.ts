// Kiro, drawn from the Kiro logo (Claude Code, Sena 26 Nov: "Kiro should look exactly like Kiro", drawn in code
// so its arms and mouth stay ours to move). The outline was traced from the ghost in the Kiro app icon and
// extruded with a deep bevel, so from the front it is the logo and from the side a soft, puffy ghost. Eyes sit
// where the logo has them. A mouth, hidden at rest like the logo, opens with the loudness of Kiro's voice, and
// two small arms, tucked in at rest, carry its gestures.
import * as THREE from "three";

/** The logo ghost's outline, height 1, origin at the bottom centre, y up (traced from Kiro.icns). */
const OUTLINE: [number, number][] = [[0.3974, 0.3765], [0.3942, 0.3566], [0.3908, 0.3369], [0.3855, 0.3177], [0.3793, 0.2989], [0.3738, 0.2802], [0.3666, 0.2621], [0.3618, 0.2431], [0.3544, 0.2251], [0.346, 0.2076], [0.3382, 0.1895], [0.3288, 0.1723], [0.3199, 0.1546], [0.3107, 0.1366], [0.299, 0.1202], [0.2872, 0.1037], [0.2731, 0.0892], [0.2589, 0.0746], [0.2443, 0.06], [0.228, 0.0477], [0.2118, 0.0346], [0.1941, 0.0239], [0.1754, 0.015], [0.1559, 0.0079], [0.1361, 0.0019], [0.1152, 0.0004], [0.094, 0.0019], [0.0726, 0.009], [0.0513, 0.0254], [0.031, 0.0602], [0.0144, 0.0643], [-0.0026, 0.0511], [-0.0212, 0.038], [-0.0408, 0.0278], [-0.0613, 0.0205], [-0.0835, 0.0109], [-0.1059, 0.0062], [-0.1293, 0.002], [-0.1532, 0.0001], [-0.1764, 0.0021], [-0.1984, 0.0079], [-0.2199, 0.0157], [-0.239, 0.0277], [-0.2546, 0.0443], [-0.2674, 0.0635], [-0.2763, 0.0858], [-0.2783, 0.1129], [-0.2783, 0.1395], [-0.2727, 0.1679], [-0.2634, 0.1961], [-0.2544, 0.2213], [-0.3244, 0.2038], [-0.3653, 0.2074], [-0.3906, 0.221], [-0.4051, 0.2402], [-0.4108, 0.2626], [-0.409, 0.2865], [-0.4033, 0.3103], [-0.3927, 0.3337], [-0.3817, 0.3557], [-0.3713, 0.3765], [-0.3617, 0.3962], [-0.3548, 0.4153], [-0.3486, 0.434], [-0.3433, 0.4525], [-0.3398, 0.4714], [-0.336, 0.4904], [-0.3347, 0.5105], [-0.3305, 0.5301], [-0.3293, 0.5516], [-0.3275, 0.5739], [-0.3235, 0.596], [-0.3219, 0.6208], [-0.3178, 0.6455], [-0.3147, 0.6728], [-0.309, 0.6999], [-0.302, 0.7279], [-0.2929, 0.756], [-0.2817, 0.784], [-0.2688, 0.8126], [-0.2542, 0.8418], [-0.2357, 0.8673], [-0.2145, 0.8905], [-0.1921, 0.9145], [-0.1668, 0.9341], [-0.1399, 0.9525], [-0.1111, 0.9668], [-0.0811, 0.9798], [-0.0499, 0.9885], [-0.018, 0.9955], [0.0144, 1.0], [0.047, 0.9991], [0.0797, 0.9975], [0.112, 0.9923], [0.1433, 0.9828], [0.1744, 0.9735], [0.204, 0.96], [0.232, 0.9433], [0.2577, 0.9229], [0.2827, 0.9029], [0.3048, 0.8795], [0.3248, 0.8545], [0.343, 0.8288], [0.3577, 0.8004], [0.3709, 0.7724], [0.3815, 0.7436], [0.3908, 0.7154], [0.396, 0.6855], [0.4014, 0.6576], [0.4049, 0.6301], [0.409, 0.6043], [0.4107, 0.5784], [0.4107, 0.5529], [0.411, 0.5287], [0.4106, 0.5052], [0.4107, 0.4827], [0.4086, 0.4603], [0.407, 0.4387], [0.4052, 0.4176], [0.4014, 0.3968]];
/** The logo's eyes as [x0, y0, x1, y1] in the same units. */
const EYES: [number, number, number, number][] = [[-0.0001, 0.5689, 0.0943, 0.7177], [0.1705, 0.5689, 0.2613, 0.7177]];

export interface KiroFigure {
  group: THREE.Group;
  /** The part that floats, sways and squashes. */
  body: THREE.Group;
  eyes: THREE.Object3D[];
  mouth: THREE.Mesh;
  arms: THREE.Group[];
}

/** Height in metres, bottom of the sheet at `base`. */
export function buildKiroFigure(height = 0.98, base = 1.1, tint = 0x8b5cf6): KiroFigure {
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);
  const shape = new THREE.Shape();
  const P = OUTLINE.map(([x, y]) => new THREE.Vector2(x * height, y * height));
  shape.moveTo(P[0]!.x, P[0]!.y);
  shape.splineThru([...P.slice(1), P[0]!]);
  const depth = 0.2, bevel = 0.15;
  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: 0.07, bevelSegments: 10, curveSegments: 4, steps: 1 });
  geo.translate(0, base, -depth / 2);
  geo.computeVertexNormals();
  const skin = new THREE.MeshPhysicalMaterial({ color: 0xfbf9ff, emissive: tint, emissiveIntensity: 0.18, roughness: 0.35, clearcoat: 0.6 });
  body.add(new THREE.Mesh(geo, skin));
  const front = depth / 2 + bevel; // the flat face, where the logo's features sit
  const ink = new THREE.MeshBasicMaterial({ color: 0x111014 });
  const eyes: THREE.Object3D[] = [];
  for (const [x0, y0, x1, y1] of EYES) {
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.5, 20, 14), ink);
    e.scale.set((x1 - x0) * height, (y1 - y0) * height, 0.02);
    e.position.set(((x0 + x1) / 2) * height, base + ((y0 + y1) / 2) * height, front + 0.004);
    body.add(e);
    eyes.push(e);
  }
  // Mouth under the eyes: an oval that opens with the voice (scale.y), hidden while Kiro is silent.
  const ex = ((EYES[0]![0] + EYES[1]![2]) / 2) * height, ey = base + (EYES[0]![1] * height) - 0.075;
  // A happy open mouth (Sena, 4 Dec: "it talks as if it were sad"): the lower half of a disc, flat on top and
  // round below, so however wide the voice opens it the shape stays a smile, never an "o".
  const mouth = new THREE.Mesh(new THREE.CircleGeometry(0.5, 24, Math.PI, Math.PI), new THREE.MeshBasicMaterial({ color: 0x3a1430 }));
  mouth.scale.set(0.08, 0.001, 1);
  mouth.position.set(ex, ey, front + 0.004);
  mouth.visible = false;
  body.add(mouth);
  // Soft pink cheeks just outside and below the eyes: a friendly face even when the mouth is closed.
  const blush = new THREE.MeshBasicMaterial({ color: 0xff9fc0, transparent: true, opacity: 0.45, depthWrite: false });
  for (const [x0, , x1] of EYES) {
    const c = new THREE.Mesh(new THREE.CircleGeometry(0.5, 20), blush);
    const cx = ((x0 + x1) / 2) * height + (x0 < 0.1 ? -0.05 : 0.05);
    c.scale.set(0.055, 0.03, 1);
    c.position.set(cx, ey + 0.005, front + 0.003);
    body.add(c);
  }
  // Arms: soft white nubs pivoting at the shoulders, mostly inside the body at rest so the logo silhouette holds.
  const arms: THREE.Group[] = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.3 * height + 0.02, base + 0.55 * height, 0);
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.16, 8, 14), skin);
    arm.position.set(side * 0.03, -0.12, 0);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.065, 16, 12), skin);
    hand.position.set(side * 0.05, -0.22, 0.01);
    pivot.add(arm, hand);
    pivot.rotation.z = side * 0.25;
    body.add(pivot);
    arms.push(pivot);
  }
  body.userData.eyes = eyes;
  body.userData.kiroArms = arms;
  body.userData.mouth = mouth;
  return { group, body, eyes, mouth, arms };
}
