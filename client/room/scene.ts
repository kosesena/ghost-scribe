// Scene base (design 12.1, 12.4, 12.7, 12.9; Req 11.1, 11.3, 11.16). Loaded only by dynamic import().
// WebGL canvas (aria-hidden) under a CSS3D layer that holds the panels (panels3d.ts).
import * as THREE from "three";
import { CSS3DRenderer } from "three/examples/jsm/renderers/CSS3DRenderer.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { applyEntrance, buildLobby, buildRoom, CODED_LOBBY_ANCHORS, crowdPerson, disposeProps, person, poseCrowdPerson, type RoomAnchors } from "./props";
import { createCrowd } from "./crowd";
import { createCrowdDriver } from "./crowdDriver";
import { buildHalloween } from "./halloween";
import { buildAmbulanceGlass } from "./vehicles";
import { createVillaSource, disposeVilla, villaMessage, type VillaState } from "./villa";
import { createEntrance } from "./entrance";
import { buildKiroFigure } from "./kiroFigure";
import { RULES } from "../../shared/rules";
import { dragPose, lookPose, walkPose, insideBox, wheelFactor, zoomPose } from "./orbit";
import { createPortraitMaker } from "./portrait";
import { createPanels3D } from "./panels3d";
import type { PanelSlots } from "./slots";
import type { RoomViewModel, ShotName } from "./viewModel";
import { BACK_WALL_Z, CSS_SCALE, fovFor } from "./layout";
import { CAMERA_FOV, INDOOR_FOV, VILLA_DX, VILLA_X, VILLA_Z, SHOTS, holdAt, moveDone, poseAt, startMove, type CameraMove, type CameraView, type Pose, type Approach } from "./shots";

export type WaitingPatientId = "p1" | "p2" | "p3";

export interface SceneOptions {
  shot: ShotName;
  reducedMotion: boolean;
  /** Called every rendered frame with performance.now(). Feeds the frame-rate watch. */
  onFrame?: (nowMs: number) => void;
  /** Called when the loop stops (tab hidden), so a watcher can reset. */
  onPause?: () => void;
  /** Called when the visitor goes in from the scene itself: the door button, or zooming into the villa. */
  onEnter?: () => void;
  /** Called when Kiro's tour starts (true) or ends (false), so the greeting can step aside. */
  onTour?: (active: boolean) => void;
  /** A waiting patient in the reception was clicked: the app checks them in and starts their demo visit. */
  onPatientChosen?: (id: WaitingPatientId, start?: boolean) => void;
}

export interface RoomScene {
  setShot(shot: ShotName, reducedMotion: boolean): void;
  /** Glide to a named view (cut with reduced motion). Live restores the default pose exactly. */
  setView(view: CameraView | Approach, reducedMotion: boolean): void;
  /** The patient's portrait as a PNG data URL, drawn from the figure; undefined if it cannot be rendered. */
  portrait(patientId: string): string | undefined;
  /** Apply the view model: patient entrance, bubbles, warning, lobby, note sheet, speaker lean. */
  setModel(model: RoomViewModel, reducedMotion: boolean): void;
  /** Containers on the 3D screens; React portals the panels into them. */
  readonly slots: PanelSlots;
  readonly css3d: { scene: THREE.Scene; element: HTMLElement };
  readonly anchors: RoomAnchors;
  readonly canvas: HTMLCanvasElement;
  /** Kiro's dialogue: turn to the patients waiting at reception, or start Kiro's tour. */
  lookAtPatients(): void;
  startTour(): void;
  /** Night mode for the 3D scene only (Sena: "a day mode and a night mode, spookier"); panels are unchanged. */
  setNight?(night: boolean): void;
  /** Kiro is speaking a line (a small nod and lifted arms). */
  setKiroTalking?(talking: boolean): void;
  /** A gesture on a cue word: open arms, a hand to its chest, pointing, a raised palm. */
  kiroGesture?(gesture: "open" | "self" | "point" | "palm" | "exam" | "rules" | "patients"): void;
  /** Loudness of Kiro's voice, 0 to 1: the mouth opens and the body squashes with it. */
  setKiroLevel?(level: number): void;
  dispose(): void;
}

const toVec = (v: { x: number; y: number; z: number }) => new THREE.Vector3(v.x, v.y, v.z);

export function start(host: HTMLElement, opts: SceneOptions): RoomScene {
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  // The canvas sits OVER the CSS3D layer and lets pointer events through. Each panel gets a transparent
  // "hole" mesh in the WebGL scene (syncHoles), so a person standing in front of the wall screen hides
  // its text the way a real body would, instead of the text drawing over everything (Claude Code).
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none";

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

  const css = new CSS3DRenderer();
  css.domElement.style.cssText = "position:absolute;inset:0;pointer-events:none";
  host.appendChild(css.domElement);
  host.appendChild(canvas);

  const scene = new THREE.Scene();
  renderer.setClearColor(0xe7ddcf, 1); // opaque everywhere except the panel holes
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = envTarget.texture;
  scene.environmentIntensity = 0.5;
  pmrem.dispose();

  // Warm hemisphere fill plus one warm directional light with a soft shadow (12.7). The pendant lamp
  // is an emissive prop, not a light, so only one light casts shadows (11.16).
  const hemi = new THREE.HemisphereLight(0xfff3e2, 0xb89f80, 1.25); // a touch brighter: even downlight fill
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffdcb0, 1.8);
  sun.position.set(-4, 7, 5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.radius = 6;
  sun.shadow.normalBias = 0.03;
  Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 20 });
  scene.add(sun);

  const catcher = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ opacity: 0.22 }));
  catcher.rotation.x = -Math.PI / 2;
  catcher.position.y = 0.002;
  catcher.receiveShadow = true;
  scene.add(catcher);

  // Night mode (Claude Code, Sena 26 Nov: "this is day mode; let's make a night mode, spookier", agreed as
  // "eerie but warm": it is still a clinic). Only the 3D scene changes: a navy sky with a haloed moon and
  // stars, light fog, cool moonlight instead of the sun, warm light in the windows, the garden ghosts glowing.
  // The orb lights, pumpkins, light string and ceiling strips are lit materials, so they carry the night.
  // Everything eases over about a second, so switching is a moment in the video. Indoors stays readable.
  let night = false, nightK = 0;
  const DAY = { clear: new THREE.Color(0xe7ddcf), sky: 0xfff3e2, ground: 0xb89f80, hemi: 1.25, sun: 1.8, sunColor: new THREE.Color(0xffdcb0), env: 0.5, exposure: 1.05 };
  const NIGHT = { clear: new THREE.Color(0x121831), sky: 0x6f7fb8, ground: 0x1b1d2a, hemiOut: 0.45, hemiIn: 1.15, sun: 0.6, sunColor: new THREE.Color(0xa9b8ff), env: 0.18, exposure: 1.0 };
  const skyDay = new THREE.Color(DAY.sky), skyNight = new THREE.Color(NIGHT.sky), grDay = new THREE.Color(DAY.ground), grNight = new THREE.Color(NIGHT.ground);
  // Indoors at night the ceiling strips light the rooms (Sena: "inside is very dark"): warm, not moonlit grey.
  const skyIn = new THREE.Color(0xffe2bd), grIn = new THREE.Color(0x8a6e52);
  const clearNow = new THREE.Color();
  const fog = new THREE.Fog(NIGHT.clear.getHex(), 22, 75);
  const nightSky = new THREE.Group();
  nightSky.visible = false;
  const nightMats: THREE.Material[] = [];
  {
    const moonAt = new THREE.Vector3(5, 4.5, -55); // relative to the eye: low, just above the roofline in the garden framing (the camera looks down)
    const moonMat = new THREE.MeshBasicMaterial({ color: 0xf3f0e2, fog: false, transparent: true });
    const moon = new THREE.Mesh(new THREE.CircleGeometry(2.4, 40), moonMat);
    moon.position.copy(moonAt);
    moon.lookAt(0, 2, 10);
    let haloTex: THREE.Texture | undefined;
    if (typeof document !== "undefined") {
      const cv = document.createElement("canvas"); cv.width = cv.height = 128;
      const x = cv.getContext("2d");
      if (x) { const gr = x.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, "rgba(220,228,255,0.9)"); gr.addColorStop(0.3, "rgba(200,210,255,0.35)"); gr.addColorStop(1, "rgba(200,210,255,0)"); x.fillStyle = gr; x.fillRect(0, 0, 128, 128); haloTex = new THREE.CanvasTexture(cv); }
    }
    const haloMat = new THREE.SpriteMaterial({ map: haloTex ?? null, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    const halo = new THREE.Sprite(haloMat);
    halo.scale.set(16, 16, 1);
    halo.position.copy(moonAt);
    const starPos: number[] = [];
    let seed = 11;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 900; i++) {
      const a = rnd() * Math.PI * 2, el = rnd() * rnd() * 1.1, r = 70; // denser near the horizon, where the garden framing sees sky // within the camera's 100 m far plane
      starPos.push(Math.cos(a) * Math.cos(el) * r, Math.sin(el) * r, Math.sin(a) * Math.cos(el) * r);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute("position", new THREE.Float32BufferAttribute(starPos, 3));
    const starMat = new THREE.PointsMaterial({ color: 0xffffff, size: 2.4, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.85 });
    nightSky.add(new THREE.Points(starGeo, starMat), halo, moon);
    nightMats.push(moonMat, haloMat, starMat);
  }
  scene.add(nightSky);
  let villaGlass: THREE.MeshStandardMaterial | undefined;
  const ghostSkins: THREE.MeshPhysicalMaterial[] = [];
  const applyNight = (inside: boolean, snap: boolean) => {
    const target = night ? 1 : 0;
    if (!snap && nightK === target) return;
    nightK = snap ? target : nightK + (target - nightK) * 0.06;
    if (Math.abs(nightK - target) < 0.002) nightK = target;
    const k = nightK;
    renderer.setClearColor(clearNow.copy(DAY.clear).lerp(NIGHT.clear, k), 1);
    hemi.color.copy(skyDay).lerp(inside ? skyIn : skyNight, k);
    hemi.groundColor.copy(grDay).lerp(inside ? grIn : grNight, k);
    hemi.intensity = THREE.MathUtils.lerp(DAY.hemi, inside ? NIGHT.hemiIn : NIGHT.hemiOut, k);
    sun.intensity = THREE.MathUtils.lerp(DAY.sun, NIGHT.sun, k);
    sun.color.copy(DAY.sunColor).lerp(NIGHT.sunColor, k);
    scene.environmentIntensity = THREE.MathUtils.lerp(DAY.env, inside ? 0.4 : NIGHT.env, k);
    renderer.toneMappingExposure = THREE.MathUtils.lerp(DAY.exposure, NIGHT.exposure, k);
    scene.fog = k > 0.01 ? fog : null;
    fog.near = THREE.MathUtils.lerp(120, 22, k);
    fog.far = THREE.MathUtils.lerp(200, 75, k);
    nightSky.visible = k > 0.01;
    for (const m of nightMats) m.opacity = k;
    if (villaGlass) { villaGlass.emissive.setHex(0xffb35c); villaGlass.emissiveIntensity = 0.55 * k; }
    for (const m of ghostSkins) m.emissiveIntensity = 0.22 + 0.9 * k;
  };
  let lastInside = false;
  let kiroTalking = false, talkK = 0, kiroLevel = 0, kiroLevelAt = -1, mouthK = 0;
  let kiroGestureNow: { g: "open" | "self" | "point" | "palm"; t: number } | undefined;

  const { group: room, anchors } = buildRoom();
  const codedLobby = buildLobby();
  scene.add(room, codedLobby);
  // Crowd (9.38 to 9.40): visual only, runs while the lobby shot is active. It starts on the coded lobby's
  // anchors and snaps to the villa's when the model swaps in.
  const crowd = createCrowd(CODED_LOBBY_ANCHORS, Math.floor(Math.random() * 2 ** 31), { reduced: opts.reducedMotion });
  const crowdDriver = createCrowdDriver(scene, crowd);
  crowdDriver.sync();
  const halloween = buildHalloween(); // Halloween clinic day: pumpkins, lights, lanterns, bats, sweets
  halloween.group.position.x = VILLA_DX; // built in villa (Blender) x
  scene.add(halloween.group);
  scene.add(buildAmbulanceGlass().translateX(VILLA_DX));
  // Pool sound (Sena: "when we go to the pool, with the camera too, the water should be heard"): a quiet
  // water loop whose volume follows the camera's distance to the pool (villa.blend centre x -6.5, y -9.0),
  // full within 3 m and silent beyond 12 m. Browsers only allow sound after a click or key, so it starts on
  // the first one; it pauses with the render loop and stops on dispose.
  const poolAt = new THREE.Vector3(VILLA_X(-6.5), 0.6, VILLA_Z(-8.1)); // the water blade on the pool's house side
  const poolSound = typeof Audio === "undefined" ? undefined : new Audio("/audio/pool.mp3");
  if (poolSound) { poolSound.loop = true; poolSound.volume = 0; }
  let poolArmed = false;
  const armPool = () => {
    if (poolArmed || !poolSound) return;
    poolArmed = true;
    try { void poolSound.play()?.catch(() => { poolArmed = false; }); } catch { poolArmed = false; }
  };
  host.addEventListener("pointerdown", armPool);
  window.addEventListener("keydown", armPool);
  let shotName: ShotName = opts.shot;
  // Status line for the villa load: polite live region, text only on the lobby shot.
  let villaState: VillaState = { status: "loading" };
  const statusLine = document.createElement("p");
  statusLine.setAttribute("role", "status");
  statusLine.setAttribute("aria-live", "polite");
  statusLine.style.cssText = "position:absolute;left:12px;bottom:12px;margin:0;padding:4px 10px;font:13px system-ui,sans-serif;color:#3a3226;background:rgba(247,243,236,0.85);border-radius:6px;pointer-events:none;z-index:2";
  host.appendChild(statusLine);
  const showStatus = () => {
    const text = shotName === "lobby" ? villaMessage(villaState) : "";
    statusLine.textContent = text;
    statusLine.style.display = text ? "" : "none";
    // While the villa loads, a full curtain instead of the bare placeholder lobby (Sena, 4 Dec: "it looks like
    // this for a while when it opens").
    statusLine.classList.toggle("room-curtain", villaState.status === "loading" && !!text);
  };
  showStatus();
  let villaGroup: THREE.Object3D | undefined;
  // Roof and upper floor show only from outside the villa; inside, they lift away like a doll's house.
  let villaRoofs: THREE.Object3D[] = [];
  let outsideView = opts.shot === "lobby";
  // The exam room's front wall and door show in the villa; during a visit it lifts away like the roof.
  let examFront: THREE.Object3D | undefined;
  let overviewOn = false;
  // Going in (Sena, 24 Nov: "there has to be something to go in, not just zooming"): a door button on the
  // villa's front door, and zooming into the building walks you in through the door instead of the wall.
  let villaBox: THREE.Box3 | undefined;
  const doorPoint = new THREE.Vector3();
  const doorLeaves: { hinge: THREE.Group; side: -1 | 1 }[] = [];
  let doorAngle = 0;
  const doorButton = document.createElement("button");
  doorButton.type = "button";
  doorButton.className = "room-door-button";
  doorButton.textContent = "Enter the clinic";
  doorButton.style.display = "none";
  host.appendChild(doorButton);
  const projected = new THREE.Vector3();
  let doorCheck = 0;
  let doorSeen = true;
  let enterClinic = () => {};
  doorButton.addEventListener("click", () => enterClinic());
  doorButton.addEventListener("pointerdown", (e) => e.stopPropagation());
  // Stairs (Sena: "let us climb the stairs"): one button glides up the flight to the upper landing, and
  // back down from there. The flight runs along the left wall behind the reception desk (villa.blend).
  // The demo visits wait in the reception as people (Sena, 26 Nov: "the scenarios should meet us when we
  // visit the clinic"): three patients stand in front of Kiro's desk, each with a name card. Clicking one
  // checks them in with their synthetic ID card and starts their recorded visit.
  // Two sit in the armchairs against the hall's back wall, facing the door (Sena, 4 Dec: "seat the patients across there"), the third stands by them.
  const WAITING: { id: WaitingPatientId; name: string; why: string; at: [number, number]; seated: boolean; look: Parameters<typeof person>[0] }[] = [
    { id: "p1", name: "Maria Lindqvist", why: "Headache and fever", at: [1.05, 11.385], seated: true, look: { top: 0xb9a3d6, trousers: 0x3e4b5e, hair: 0xb8b4ad, hairStyle: "bun" } },
    { id: "p2", name: "Tomas Okafor", why: "Sore throat", at: [2.35, 11.1], seated: false, look: { top: 0x2f7d74, trousers: 0x2e3440, hair: 0x1b1512, hairStyle: "short" } },
    { id: "p3", name: "Priya Nandakumar", why: "Knee pain", at: [-1.05, 11.385], seated: true, look: { top: 0xd9a441, trousers: 0x2e3a4f, hair: 0x1f1512, hairStyle: "long" } },
  ];
  const waiting: { id: WaitingPatientId; fig: THREE.Group; tag: HTMLButtonElement; head: number }[] = [];
  for (const w of WAITING) {
    const f = crowdPerson(w.look);
    poseCrowdPerson(f, w.seated, false, 0);
    const fig = f.group;
    fig.position.set(VILLA_X(w.at[0]), 0, VILLA_Z(w.at[1]));
    fig.rotation.y = 0; // facing the front door and the reception
    fig.visible = false;
    scene.add(fig);
    const tag = document.createElement("button");
    tag.type = "button";
    tag.className = "room-patient-tag";
    tag.innerHTML = `<b></b><span></span><i>Start visit ▸</i>`;
    tag.querySelector("b")!.textContent = w.name;
    tag.querySelector("span")!.textContent = w.why;
    tag.setAttribute("aria-label", `Check in ${w.name} (${w.why.toLowerCase()}) and start the recorded visit`);
    tag.style.display = "none";
    tag.addEventListener("pointerdown", (e) => e.stopPropagation());
    tag.addEventListener("click", () => opts.onPatientChosen?.(w.id));
    host.appendChild(tag);
    waiting.push({ id: w.id, fig, tag, head: w.seated ? 1.75 : 2.05 });
  }
  const stairButton = document.createElement("button");
  stairButton.type = "button";
  stairButton.className = "room-door-button";
  stairButton.style.display = "none";
  host.appendChild(stairButton);
  stairButton.addEventListener("pointerdown", (e) => e.stopPropagation());
  const stairPoint = new THREE.Vector3(-2.9, 2.2, VILLA_Z(5.6));
  // No receptionist (Sena, 24 Nov): Kiro, a friendly ghost, greets patients behind the reception desk.
  const greeter = buildGreeter();
  const gardenGhosts: { g: THREE.Group; home: THREE.Vector3; phase: number; roam: number; job?: GhostJob; sit?: number; leg: number; wait: number; nextLine?: number; hiUntil?: number; hiAgain?: number; to?: number }[] = [];
  // The gardener's round (Sena: "not wandering, give them a purpose"): the plants by the door, the olive
  // trees and the cypresses at the gate, from villa.blend (x, Blender y). It stops beside each and waters it.
  const PLANTS: [number, number][] = [[-1.6, -0.8], [-9.0, -3.5], [-2.4, -14.4], [2.4, -14.4], [13.9, -3.0], [1.6, -0.9]];
  // "Hi!" bubbles (Sena: "when people walk past, say hi and wave"): a ghost greets a passer-by and they answer.
  let lastJobTick = 0;
  const sayBubbles: { s: THREE.Sprite; until: number; follow?: () => THREE.Vector3 | undefined; y: number }[] = [];
  const say = (text: string, at: THREE.Vector3, y: number, until: number, follow?: () => THREE.Vector3 | undefined) => {
    if (typeof document === "undefined") return;
    const c = document.createElement("canvas"); c.width = 256; c.height = 112;
    const x = c.getContext("2d");
    if (!x) return;
    x.fillStyle = "rgba(255,255,255,0.95)"; x.beginPath(); x.roundRect(8, 8, 240, 72, 36); x.fill();
    x.beginPath(); x.moveTo(110, 78); x.lineTo(128, 104); x.lineTo(146, 78); x.fill();
    x.fillStyle = "#2b2140"; x.font = "600 44px system-ui, sans-serif"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(text, 128, 46);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthWrite: false }));
    sp.scale.set(0.62, 0.27, 1); sp.position.copy(at).setY(y); scene.add(sp);
    sayBubbles.push({ s: sp, until, ...(follow ? { follow } : {}), y });
  };
  const upstairs: THREE.Object3D[] = [];
  const villa = createVillaSource((st) => {
    villaState = st;
    if (st.status === "ready") {
      const m = villa.model();
      if (m) {
        // Swap: the villa replaces the coded lobby; members snap to the matching anchors of the villa.
        scene.add(m.group);
        villaGroup = m.group;
        examFront = m.group.getObjectByName("cutaway_examfront");
        villaRoofs = ["cutaway_roof", "cutaway_upper", "cutaway_upper_roof"].map((n) => m.group.getObjectByName(n)).filter((o): o is THREE.Object3D => !!o);
        m.group.updateMatrixWorld(true);
        // Glass does not write depth, so panes seen through other panes do not flicker (Sena: "the upstairs glass shimmers").
        m.group.traverse((o) => { const mm = (o as THREE.Mesh).material as THREE.Material | undefined; if (mm && !Array.isArray(mm) && mm.name === "Glass") { mm.depthWrite = false; villaGlass = mm as THREE.MeshStandardMaterial; } });
        const roof = m.group.getObjectByName("cutaway_roof");
        if (roof) villaBox = new THREE.Box3().setFromObject(roof).expandByScalar(0.3);
        // Linear light lines in the ground-floor ceiling (Sena: "recessed lights, the ceiling looks empty", then
        // "no, lit, I wanted the light like a string"): long thin LED strips across the rooms, each with a soft
        // glow spreading on the ceiling around it. Each row is sampled with rays up from 3 m; a strip runs only
        // where the ceiling is continuous, so none crosses the stairwell or goes outdoors. They are children of
        // the ceiling, so they lift away with it.
        if (roof) {
          const ray = new THREE.Raycaster(), down = new THREE.Raycaster();
          const up = new THREE.Vector3(0, 1, 0), DOWN = new THREE.Vector3(0, -1, 0);
          const isUnder = (o: THREE.Object3D | null, root: THREE.Object3D) => { for (let p = o; p; p = p.parent) if (p === root) return true; return false; };
          const stripMat = new THREE.MeshBasicMaterial({ color: 0xfffaf0 });
          let glowMap: THREE.Texture | undefined;
          if (typeof document !== "undefined") {
            const cv = document.createElement("canvas");
            cv.width = 4; cv.height = 64;
            const x = cv.getContext("2d");
            if (x) {
              const gr = x.createLinearGradient(0, 0, 0, 64);
              gr.addColorStop(0, "rgba(255,244,220,0)");
              gr.addColorStop(0.5, "rgba(255,244,220,1)");
              gr.addColorStop(1, "rgba(255,244,220,0)");
              x.fillStyle = gr; x.fillRect(0, 0, 4, 64);
              glowMap = new THREE.CanvasTexture(cv);
            }
          }
          const glowMat = new THREE.MeshBasicMaterial({ map: glowMap ?? null, color: 0xfff1d6, transparent: true, opacity: 0.65, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
          const STEP = 0.15;
          for (const by of [2.2, 5.2, 8.2, 11.2, 14.2]) {
            let run: THREE.Vector3[] = [];
            const flush = () => {
              if (run.length * STEP >= 1.2) {
                const a = run[0]!, b = run[run.length - 1]!;
                const len = b.x - a.x - 0.5, cx = (a.x + b.x) / 2, y = a.y;
                const strip = new THREE.Mesh(new THREE.BoxGeometry(len, 0.012, 0.035), stripMat);
                strip.position.set(cx, y - 0.008, a.z);
                const glow = new THREE.Mesh(new THREE.PlaneGeometry(len + 0.3, 0.7), glowMat);
                glow.rotation.x = Math.PI / 2; // on the ceiling, facing down
                glow.position.set(cx, y - 0.003, a.z);
                scene.add(strip, glow);
                roof.attach(strip);
                roof.attach(glow);
              }
              run = [];
            };
            for (let bx = -10.2; bx <= 10.2; bx += STEP) {
              ray.set(new THREE.Vector3(VILLA_X(bx), 3.0, VILLA_Z(by)), up);
              ray.far = 0.8;
              let hit: THREE.Intersection | undefined = ray.intersectObject(roof, true)[0];
              if (hit) { // an interior wall right under the ceiling breaks the strip, so none runs through a wall
                down.set(new THREE.Vector3(VILLA_X(bx), hit.point.y - 0.02, VILLA_Z(by)), DOWN);
                down.far = 0.6;
                if (down.intersectObject(m.group, true).some((h) => !isUnder(h.object, roof))) hit = undefined;
              }
              const last = run[run.length - 1];
              if (hit && (!last || Math.abs(hit.point.y - last.y) < 0.02)) run.push(hit.point.clone());
              else { flush(); if (hit) run.push(hit.point.clone()); }
            }
            flush();
          }
        }
        const upperRoof = m.group.getObjectByName("cutaway_upper_roof");
        if (villaBox && upperRoof) villaBox.union(new THREE.Box3().setFromObject(upperRoof));
        if (villaBox) villaBox.min.y = -1;
        m.group.getObjectByName("villa_door")?.getWorldPosition(doorPoint);
        doorPoint.y += 1.3;
        // Front door (Claude Code, Sena 24 Nov: "the door should open as you go in"): two oak leaves hinged
        // at the frame, in the villa's own coordinates (glTF: Blender x, z, -y). They swing inward on entering.
        let oak: THREE.Material | undefined;
        m.group.traverse((o) => { const mm = (o as THREE.Mesh).material as THREE.Material | undefined; if (!oak && mm && !Array.isArray(mm) && mm.name === "Oak") oak = mm; });
        const handleMat = new THREE.MeshStandardMaterial({ color: 0xd9dde0, metalness: 0.85, roughness: 0.25 });
        for (const side of [-1, 1] as const) {
          const hinge = new THREE.Group();
          hinge.position.set(side * 0.9, 0, 0.1);
          const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.89, 2.6, 0.07), oak ?? new THREE.MeshStandardMaterial({ color: 0xc89b6a, roughness: 0.6 }));
          leaf.position.set(-side * 0.445, 1.3, 0);
          leaf.castShadow = true;
          hinge.add(leaf);
          for (const face of [-1, 1]) {
            const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.9, 10), handleMat);
            bar.position.set(-side * 0.8, 1.15, face * 0.075);
            hinge.add(bar);
          }
          m.group.add(hinge);
          doorLeaves.push({ hinge, side });
        }
        // Single floor since 4 Dec (Sena: "make it one floor"): no upstairs offices, no people up there.
        const rec = m.group.getObjectByName("room_reception");
        if (rec) { greeter.position.copy(rec.getWorldPosition(new THREE.Vector3())); greeter.position.x += -0.35; scene.add(greeter); greeterHome.copy(greeter.position); kiroTo.copy(greeterHome); }
        m.group.getObjectByName("vet_door")?.getWorldPosition(vetPoint);
        // Ghost town (Sena, 26 Nov: "ghosts and people living happily together"): friendly ghosts in the garden.
        const at = (n: string, dx = 0, dz = 0) => { const v = m.group.getObjectByName(n)?.getWorldPosition(new THREE.Vector3()); return v ? v.add(new THREE.Vector3(dx, 0, dz)) : undefined; };
        const spots: { p: THREE.Vector3 | undefined; kind: GhostKind; size: number; roam?: number; job?: GhostJob; sit?: number }[] = [
          { p: at("bench_2", 0.75, 0.15), kind: "tall", size: 0.95, job: "chat" },   // keeps the patient on the bench company
          // reads while waiting for a turn, seated at the end of the pool bench (Sena: "the reader should sit,
          // not stand"); bench_3 seat top 0.455 m, the bench runs x -7.4 to -5.6 and faces the pool
          { p: at("bench_3", -0.7, 0), kind: "round", size: 0.9, job: "read", sit: 0.455 },
          { p: at("bench_3", 0.9, 0.2), kind: "tiny", size: 0.95 },     // by the pool bench, with a lantern
          { p: at("path_1", -4, 1), kind: "hat", size: 1.05, job: "garden" }, // the gardener: waters every plant in turn
          { p: at("bench_0", -0.75, 0.15), kind: "phone", size: 0.95, job: "book" }, // booking an appointment on the phone
        ];
        for (const sp of spots) {
          if (!sp.p) continue;
          const g = buildGardenGhost(sp.kind);
          g.scale.setScalar(sp.size);
          g.position.copy(sp.p).setY(0);
          scene.add(g);
          const skinMat = g.children[0]!.userData.skin as THREE.MeshPhysicalMaterial | undefined;
          if (skinMat) ghostSkins.push(skinMat);
          gardenGhosts.push({ g, home: g.position.clone(), phase: Math.random() * 6.28, roam: sp.roam ?? 0, ...(sp.job ? { job: sp.job } : {}), ...(sp.sit !== undefined ? { sit: sp.sit } : {}), leg: 0, wait: 0 });
        }
        for (let i = 1; i <= 20; i++) {
          const a = m.group.getObjectByName(`rule_${String(i).padStart(2, "0")}`);
          if (!a) continue;
          const plate = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.46, 0.66), glowMat);
          a.getWorldPosition(plate.position);
          plate.position.x -= 0.03; // just proud of the drawer front, facing the room
          plate.visible = false;
          plate.userData.baseX = plate.position.x;
          scene.add(plate);
          drawerGlow.set(`R${String(i).padStart(2, "0")}`, plate);
        }
        for (const [id] of drawerGlow) {
          // Every drawer can be opened from the Rule Room (Sena, 4 Dec: "why does only R01 work?").
          const hit = document.createElement("button");
          hit.type = "button";
          hit.className = "room-drawer-hit";
          hit.setAttribute("aria-label", `Open rule ${id}`);
          hit.style.display = "none";
          hit.addEventListener("pointerdown", (e) => e.stopPropagation());
          hit.addEventListener("click", () => { navRule = id; syncDrawers(); });
          host.appendChild(hit);
          drawerHits.push({ id, hit });
        }
        syncDrawers();
        scene.remove(codedLobby);
        crowd.retarget(m.anchors);
        crowdDriver.sync();
      }
    }
    showStatus();
  });
  let villaStarted = false;  // Panels are placed in metres; the CSS scene and its camera are scaled to CSS pixels (CSS_SCALE).
  const cssScene = new THREE.Scene();
  cssScene.scale.setScalar(CSS_SCALE);
  const cssCamera = new THREE.PerspectiveCamera();
  const panels = createPanels3D(cssScene, scene, anchors);
  // Cutaway for the 360 look-around (Claude Code): a wall, and everything mounted on it, hides while the
  // camera is behind it, like a doll's house. Meshes are sorted once by which wall they sit against.
  const WALL_X = 3.5;
  room.updateMatrixWorld(true);
  const sides: { mesh: THREE.Object3D; side: "back" | "left" | "right" }[] = [];
  const bb = new THREE.Box3();
  room.traverse((o) => {
    if (!(o as THREE.Mesh).isMesh || o === anchors.doctor || o === anchors.patient) return;
    let p: THREE.Object3D | null = o;
    while (p) { if (p === anchors.doctor || p === anchors.patient) return; p = p.parent; }
    bb.setFromObject(o);
    if (bb.max.z < BACK_WALL_Z + 0.12) sides.push({ mesh: o, side: "back" });
    else if (bb.max.x < -WALL_X + 0.12) sides.push({ mesh: o, side: "left" });
    else if (bb.min.x > WALL_X - 0.12) sides.push({ mesh: o, side: "right" });
  });
  let wallPanel: THREE.Object3D | null = null;
  cssScene.traverse((o) => { if ((o as unknown as { element?: HTMLElement }).element?.classList.contains("room-wall")) wallPanel = o; });
  const cutaway = () => {
    const c = camera.position;
    // Inside the villa the exam room's walls are also the building's walls: cut them away only while the
    // camera is inside the villa's ground floor (x -10..10, back wall to front door, below the roof).
    const inVilla = !villaGroup || (Math.abs(c.x - VILLA_DX) < 10 && c.z > BACK_WALL_Z && c.z < VILLA_Z(0) && c.y < 3.6);
    const hidden = { back: inVilla && c.z < BACK_WALL_Z, left: inVilla && c.x < -WALL_X, right: !villaGroup && c.x > WALL_X }; // in the villa the right wall faces the hall: never cut away, or the hall sees into the room
    for (const { mesh, side } of sides) mesh.visible = !hidden[side];
    if (wallPanel) (wallPanel as THREE.Object3D).visible = !hidden.back;
  };
  const holeMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0, blending: THREE.NoBlending, side: THREE.DoubleSide });
  const holeGeo = new THREE.PlaneGeometry(1, 1);
  const holes = new Map<THREE.Object3D, THREE.Mesh>();
  const unscale = new THREE.Matrix4().makeScale(1 / CSS_SCALE, 1 / CSS_SCALE, 1 / CSS_SCALE);
  const size = new THREE.Matrix4();
  const syncHoles = () => {
    cssScene.updateMatrixWorld();
    cssScene.traverse((o) => {
      const el = (o as unknown as { element?: HTMLElement }).element;
      if (!el || o === cssScene) return;
      let h = holes.get(o);
      if (!h) {
        h = new THREE.Mesh(holeGeo, holeMat);
        h.matrixAutoUpdate = false;
        h.renderOrder = 10;
        scene.add(h);
        holes.set(o, h);
      }
      const w = el.offsetWidth, ht = el.offsetHeight;
      h.visible = o.visible && w > 0 && ht > 0 && el.dataset.away !== "1"; // a faded card leaves no white hole
      if (h.visible) h.matrix.multiplyMatrices(unscale, o.matrixWorld).multiply(size.makeScale(w, ht, 1));
    });
  };
  panels.setShot(opts.shot, opts.reducedMotion);
  let reduced = opts.reducedMotion;
  const lean = { doctor: 0, patient: 0 };
  let leanTarget = { doctor: 0, patient: 0 };
  anchors.doctor.rotation.order = "YXZ";
  anchors.patient.rotation.order = "YXZ";
  // Pointer sway: about 4 cm of camera drift (roughly 10 px on the live panels), off for reduced motion.
  const sway = { x: 0, y: 0, tx: 0, ty: 0 };
  const onPointer = (e: PointerEvent) => {
    const r = host.getBoundingClientRect();
    sway.tx = ((e.clientX - r.left) / Math.max(1, r.width) - 0.5) * 2;
    sway.ty = ((e.clientY - r.top) / Math.max(1, r.height) - 0.5) * 2;
  };
  host.addEventListener("pointermove", onPointer);

  const camera = new THREE.PerspectiveCamera(CAMERA_FOV, 16 / 9, 0.1, 100);
  // Idle opens outside the villa (Sena, 24 Nov): the reception shot comes after "Enter the clinic".
  const firstShot = opts.shot === "lobby" ? "outside" : opts.shot;
  let current: Pose = SHOTS[firstShot];
  let wideUntilWarn = false; // after Begin the camera holds the wide arrival until the first warning
  let move: CameraMove = startMove(current, firstShot, 0, true);
  // No walking through walls (Sena, 24 Nov): when the visitor looks around inside the villa, a ray from the
  // look-at point to the camera stops at the first visible wall or prop and the camera waits just in front
  // of it, like a game's spring arm. Set shots are left as designed; only dragged or zoomed poses collide.
  const ray = new THREE.Raycaster();
  const rayFrom = new THREE.Vector3(), rayDir = new THREE.Vector3();
  let userPosed = false;
  let walkInUntil = 0;
  // One smooth flight through every waypoint (Sena: "the camera moves too hard"): a centripetal Catmull-Rom
  // curve for the eye and one for the look-at point, eased once over the whole path at walking pace, so it
  // never stops and starts between legs.
  let path: { eye: THREE.CatmullRomCurve3; look: THREE.CatmullRomCurve3; start: number; dur: number } | null = null;
  const V = (v: { x: number; y: number; z: number }) => new THREE.Vector3(v.x, v.y, v.z);
  const glide = (legs: [Pose, number][]) => {
    userPosed = false;
    const end = legs[legs.length - 1]![0];
    if (reduced || !legs.length) {
      path = null;
      move = { from: current, to: end, startSec: nowSec(), durationSec: 0 };
      return;
    }
    const eye = new THREE.CatmullRomCurve3([V(current.position), ...legs.map((l) => V(l[0].position))], false, "centripetal");
    const look = new THREE.CatmullRomCurve3([V(current.target), ...legs.map((l) => V(l[0].target))], false, "centripetal");
    // Brisk, not slow (Sena: "don't slow it down, just soften the turns"): about 6 m/s, at most 4 s a trip.
    const dur = Math.min(4, Math.max(1.2, eye.getLength() / 6));
    path = { eye, look, start: nowSec(), dur };
    move = holdAt(current, nowSec());
    walkInUntil = nowSec() + dur + 0.3;
  };
  const easeSine = (t: number) => -(Math.cos(Math.PI * t) - 1) / 2;
  const UP = 3.9; // upper floor level
  const stairsUpLegs = (): [Pose, number][] => [
      [{ position: { x: -2.0, y: EYE, z: VILLA_Z(4.3) }, target: { x: -2.9, y: EYE + 1.2, z: VILLA_Z(7) } }, 1.0],
      [{ position: { x: -2.9, y: 2.0 + EYE, z: VILLA_Z(6.0) }, target: { x: -2.9, y: UP + EYE, z: VILLA_Z(9) } }, 1.4],
      [{ position: { x: -2.7, y: UP + EYE, z: VILLA_Z(7.6) }, target: { x: -0.5, y: UP + EYE, z: VILLA_Z(5.5) } }, 1.0],
      // Stop on the landing, facing both office doors and their name plates (Sena: "don't walk straight into a room").
      [{ position: { x: -1.2, y: UP + EYE, z: VILLA_Z(4.25) }, target: { x: -1.2, y: UP + 1.8, z: VILLA_Z(8) } }, 1.2],
  ];
  const stairsUp = () => {
    glide(stairsUpLegs());
    floorY = UP;
  };
  const stairsDownLegs = (): [Pose, number][] => [
      [{ position: { x: -2.7, y: UP + EYE, z: VILLA_Z(7.6) }, target: { x: -2.9, y: EYE, z: VILLA_Z(4) } }, 1.2],
      [{ position: { x: -2.9, y: 1.8 + EYE, z: VILLA_Z(5.8) }, target: { x: -2.9, y: EYE - 0.5, z: VILLA_Z(3) } }, 1.4],
      [{ position: { x: -1.6, y: EYE, z: VILLA_Z(3.9) }, target: { x: 0.5, y: 1.3, z: VILLA_Z(1.0) } }, 1.1],
  ];
  const stairsDown = () => {
    glide(stairsDownLegs());
    floorY = 0;
  };
  stairButton.addEventListener("click", () => (floorY > 1 ? stairsDown() : stairsUp()));

  // Tour with Kiro (Sena, 24 Nov: "what if Kiro showed us round"): Kiro floats ahead to each stop and says
  // one line; the camera follows. Nothing advances by itself: every stop waits for Next (or End tour).
  type Stop = { say: string; kiro: [number, number, number]; legs: () => [Pose, number][]; outside?: boolean; demoRule?: string };
  const P = (px: number, py: number, pz: number, tx: number, ty: number, tz: number): Pose => ({ position: { x: px, y: py, z: pz }, target: { x: tx, y: ty, z: tz } });
  /** P in villa (Blender) x. */
  const PV = (px: number, py: number, pz: number, tx: number, ty: number, tz: number): Pose => P(VILLA_X(px), py, pz, VILLA_X(tx), ty, tz);
  const toGround = (): [Pose, number][] => (floorY > 1 ? stairsDownLegs() : []);
  const vetPoint = new THREE.Vector3(VILLA_X(18), 0, VILLA_Z(-2));
  const greeterHome = new THREE.Vector3();
  const TOUR: Stop[] = [
    { say: "Welcome. I'm Kiro. I check you in from your ID, so nobody queues at a desk.", kiro: [-2.4, 0, VILLA_Z(2.6)], legs: () => [...toGround(), [SHOTS.enter, 1.2]] },
    { say: "Exam Room 1. Dr. Nord listens to you; I write the note and flag risky medicine pairs from a rule table.", kiro: [-2.2, 0, VILLA_Z(6.9)], legs: () => [...toGround(), [PV(1.0, EYE, VILLA_Z(7.95), -6.5, 1.4, VILLA_Z(7.95)), 1.6]] },
    { say: "The Rule Room. Each drawer is one rule of our medicine table, R01 to R20. When a warning shows up in the exam room, the drawer of the rule that fired lights up here. No guessing, no black box: you can always point at the rule.", kiro: [5.0, 0, VILLA_Z(11.2)], demoRule: "R05",
      legs: () => [...toGround(), [PV(1.4, EYE, VILLA_Z(10), 6, EYE, VILLA_Z(9.9)), 1], [PV(4.2, EYE, VILLA_Z(9.9), 9.4, 1.3, VILLA_Z(9.1)), 1], [PV(4.4, EYE, VILLA_Z(9.1), 9.4, 1.3, VILLA_Z(9.05)), 1]] },
    { say: "And next door, Ghost Vet. Pets deserve the same care, so they get the same scribe.", kiro: [9, 0, VILLA_Z(-4)], outside: true, legs: () => [...toGround(), [PV(0, EYE, VILLA_Z(1.4), 0, EYE, VILLA_Z(-4)), 1.0], [PV(0.3, EYE, VILLA_Z(-13), 0, EYE, VILLA_Z(-20)), 1.8], [PV(9, EYE, VILLA_Z(-17.5), 24, EYE, VILLA_Z(-12)), 1.6], [vetView(), 1.6]] },
  ];
  // The vet stop: out through the gate, along the pavement and up to the vet's front garden next door.
  const vetView = (): Pose => P(vetPoint.x - 7, 3.0, vetPoint.z + 13, vetPoint.x, 1.8, vetPoint.z);
  let tourAt = -1;
  // Rooms menu (Sena, 4 Dec: "once inside we must be able to visit the rooms"): one button per room, the
  // same walk as the tour's stop for it, without Kiro talking. Shown inside the villa while no tour runs.
  const roomNav = document.createElement("nav");
  roomNav.className = "room-nav";
  roomNav.setAttribute("aria-label", "Rooms");
  roomNav.style.display = "none";
  host.appendChild(roomNav);
  roomNav.addEventListener("pointerdown", (e) => e.stopPropagation());
  roomNav.addEventListener("wheel", (e) => e.stopPropagation());
  // The one message of the project, said to the visitor in the lobby (Sena, 4 Dec: "what is the message,
  // the user has to get it"): the AI writes the chart, a fixed rule table decides the warnings.
  const story = document.createElement("aside");
  story.className = "room-story";
  story.innerHTML = `<small>What this clinic simulates</small><p>A doctor visit where nobody types. Ghost Scribe listens and writes the chart and the note.</p><b>The AI writes. A table of 20 fixed rules, each with an FDA source, decides the warnings. Never the AI.</b><ol><li>Pick a waiting patient</li><li>Listen: the chart fills as they talk</li><li>A risky medicine pair? See the rule that fired</li></ol>`;
  story.style.display = "none";
  host.appendChild(story);
  const examStart = document.createElement("button");
  examStart.type = "button";
  examStart.className = "room-exam-start";
  examStart.innerHTML = `<b>Dr. Nord's exam room</b><span>Start Maria's visit ▸</span>`;
  examStart.style.display = "none";
  examStart.addEventListener("pointerdown", (e) => e.stopPropagation());
  examStart.addEventListener("click", () => { roomVoice?.pause(); opts.onPatientChosen?.("p1", true); });
  host.appendChild(examStart);
  // Kiro speaks in every room, one short line in place of the big greeting (Sena, 4 Dec: "Kiro should talk
  // in the rooms").
  const kiroSay = document.createElement("div");
  kiroSay.className = "room-kiro-say";
  kiroSay.innerHTML = `<i>Kiro</i><p></p>`;
  kiroSay.style.display = "none";
  host.appendChild(kiroSay);
  const KIRO_SAYS: Record<string, string> = {
    "Exam room": "This is Dr. Nord's room. Ghost Scribe listens to the visit and fills the wall chart while they talk, so the doctor never types. Press the button and Maria comes in.",
    "Rule Room": "Each drawer is one rule: two medicines that are dangerous together, with its FDA source. The AI never decides a warning, only these drawers do. Open any drawer.",
  };
  let roomVoice: HTMLAudioElement | null = null;
  let kiroSayFrom = 0;
  let roomWords: [number, number][] | null = null; // per-word timings of the room line's voice (scripts/kiro-words.py)
  const ROOMS: [string, number][] = [["Reception", 0], ["Exam room", 1], ["Rule Room", 2]];
  let roomAt = "Reception";
  for (const [label, stop] of ROOMS) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    b.addEventListener("click", () => {
      const st = TOUR[stop]!;
      dropTour();
      atRule = false;
      roomAt = label;
      // Kiro's line for the room, in Kiro's voice (public/voice/kiro/room-*.mp3, scripts/kiro-voice.py).
      roomVoice?.pause();
      roomVoice = label === "Reception" || typeof Audio === "undefined" ? null : new Audio(`/voice/kiro/room-${label.split(" ")[0]!.toLowerCase()}.mp3`);
      void roomVoice?.play().catch(() => undefined);
      kiroSayFrom = nowSec();
      roomWords = null;
      if (roomVoice) {
        const want = roomVoice;
        void fetch(`/voice/kiro/room-${label.split(" ")[0]!.toLowerCase()}.words.json`).then((r) => (r.ok ? r.json() : null)).then((j: { words?: [number, number][] } | null) => { if (roomVoice === want && j?.words) roomWords = j.words; }).catch(() => undefined);
      }
      navRule = label === "Rule Room" ? "R01" : null; // the rule of our story: warfarin with an NSAID
      // Kiro goes with you and stands in the picture while it explains the room (Sena, 4 Dec).
      if (greeterHome.lengthSq() > 0) {
        if (label === "Rule Room") kiroTo.set(VILLA_X(8.75), 0, VILLA_Z(6.9));
        else if (label === "Exam room") kiroTo.set(2.0, 0, -0.4);
        else kiroTo.copy(greeterHome);
      }
      syncDrawers();
      // The exam room is seen from its doorway with the front wall lifted (Sena, 4 Dec: "we picked the exam
      // room and it only shows a door"): Dr. Nord at the desk, and one button to start the story visit.
      glide(label === "Exam room" ? [...toGround(), [PV(1.0, EYE, VILLA_Z(7.95), -6.5, 1.4, VILLA_Z(7.95)), 1.1], [PV(-2.4, EYE, VILLA_Z(7.95), -6.5, 1.3, VILLA_Z(9.5)), 0.9], [SHOTS.live, 1.1]] // to its side door (Blender y 7.5-8.4), then the visit view
        // Rule Room from its front corner, looking across the room at the drawers (Sena: "it feels low and cramped").
        : label === "Rule Room" ? [...toGround(), [PV(2.3, EYE, VILLA_Z(10), 6, EYE, VILLA_Z(10)), 1.1], [PV(4.4, 1.8, VILLA_Z(10), 9.4, 1.45, VILLA_Z(9.25)), 1.1]] // in through the door (Blender y 9.5-10.5), not through the wall
        : st.legs());
      floorY = st.kiro[1] > 1 ? UP : 0;
    });
    roomNav.appendChild(b);
  }
  // Rule drawers (Sena: "connect it, make the drawer light up"): each drawer front in the Rule Room carries
  // a warm glow plate, lit while a warning with that rule id (R01..R20, shared/rules.ts) is on screen.
  const drawerGlow = new Map<string, THREE.Mesh>();
  const glowMat = new THREE.MeshStandardMaterial({ color: 0xffc24a, emissive: 0xffa020, emissiveIntensity: 0.55, roughness: 0.5 }); // a solid lit drawer, not a see-through sheet
  const ruleLight = new THREE.PointLight(0xffc46b, 0, 4, 1.6);
  scene.add(ruleLight);
  let warnedRules = new Set<string>();
  let tourRule: string | null = null;
  const drawerHits: { id: string; hit: HTMLButtonElement }[] = [];
  let navRule: string | null = null; // the Rooms menu opens one example drawer in the Rule Room
  const syncDrawers = () => {
    for (const [id, m] of drawerGlow) m.visible = warnedRules.has(id) || tourRule === id || navRule === id;
  };
  // From a warning to its rule: a small button flies to the lit drawer and back to the visit.
  const ruleButton = document.createElement("button");
  ruleButton.type = "button";
  ruleButton.className = "room-rule-button";
  ruleButton.style.display = "none";
  host.appendChild(ruleButton);
  ruleButton.addEventListener("pointerdown", (e) => e.stopPropagation());
  let atRule = false;
  // At the Rule Room, the lit rule says what it is (Sena, 4 Dec: "this room should be better, what is this?"):
  // a card with the rule's two sides, severity, risk and public source, and the line that it is a fixed table.
  const ruleCard = document.createElement("div");
  ruleCard.className = "room-rule-card";
  ruleCard.style.display = "none";
  host.appendChild(ruleCard);
  let ruleCardFor = "";
  const showRuleCard = (id: string | undefined) => {
    const rule = id ? RULES.find((x) => x.id === id) : undefined;
    if (!rule) { ruleCard.style.display = "none"; ruleCardFor = ""; return; }
    ruleCard.style.display = "";
    if (ruleCardFor === rule.id) return;
    ruleCardFor = rule.id;
    const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
    const NAMES: Record<string, string> = { nsaid: "NSAIDs (ibuprofen, naproxen…)", ssri: "SSRIs", maoi: "MAOIs", ace_inhibitor: "ACE inhibitors", nitrate: "Nitrates", opioid: "Opioids", benzodiazepine: "Benzodiazepines", beta_blocker: "Beta blockers" };
    const side = (t: string) => esc(NAMES[t] ?? t.charAt(0).toUpperCase() + t.slice(1));
    ruleCard.innerHTML = `<div class="rc-top"><span class="rc-id">${esc(rule.id)}</span><span class="rc-sev rc-${rule.severity}">${rule.severity === "high" ? "HIGH" : "MODERATE"}</span></div>`
      + `<div class="rc-pair">${side(rule.a)} <span>+</span> ${side(rule.b)}</div>`
      + `<div class="rc-risk">${esc(rule.risk)}</div>`
      + `<div class="rc-src">Source: ${esc(rule.source)}</div>`
      + `<div class="rc-foot">One of ${RULES.length} fixed rules. The language model fills the chart; this table alone decides the warning.</div>`;
  };
  ruleButton.addEventListener("click", () => {
    if (atRule) {
      atRule = false;
      path = null;
      move = startMove(current, shotName, nowSec(), reduced);
      return;
    }
    const first = [...warnedRules].sort()[0];
    const plate = first ? drawerGlow.get(first) : undefined;
    if (!plate) return;
    atRule = true;
    const d = plate.position;
    glide([[P(2.0, 1.7, d.z + 0.3, d.x, d.y, d.z), 1], [P(d.x - 5.4, 1.7, d.z - 0.6, d.x, d.y + 0.2, d.z - 0.9), 1]]);
  });
  const kiroTo = new THREE.Vector3();
  const kiroVel = new THREE.Vector3();
  const tourCard = document.createElement("div");
  tourCard.className = "room-tour";
  tourCard.setAttribute("role", "dialog");
  tourCard.setAttribute("aria-label", "Tour with Kiro");
  tourCard.style.display = "none";
  tourCard.innerHTML = '<p class="room-tour-step"></p><p class="room-tour-say"></p><div class="room-tour-actions"><button type="button" class="room-tour-end">End tour</button><button type="button" class="room-tour-next">Next</button></div>';
  host.appendChild(tourCard);
  tourCard.addEventListener("pointerdown", (e) => e.stopPropagation());
  tourCard.addEventListener("wheel", (e) => e.stopPropagation());
  const tourButton = document.createElement("button");
  tourButton.type = "button";
  tourButton.className = "room-door-button";
  tourButton.textContent = "Tour with Kiro";
  tourButton.style.display = "none";
  host.appendChild(tourButton);
  tourButton.addEventListener("pointerdown", (e) => e.stopPropagation());
  const showStop = (i: number) => {
    tourAt = i;
    const st = TOUR[i]!;
    glide(st.legs());
    floorY = st.kiro[1] > 1 ? UP : 0;
    outsideView = !!st.outside;
    kiroTo.set(VILLA_X(st.kiro[0]), st.kiro[1], st.kiro[2]);
    tourRule = st.demoRule ?? null; // the tour lights one drawer as an example
    syncDrawers();
    if (st.outside) { const v = vetView().position; kiroTo.set(v.x, 0, v.z).lerp(vetPoint, 0.55).setY(0); }
    tourCard.querySelector(".room-tour-step")!.textContent = `Kiro's tour · ${i + 1} of ${TOUR.length}`;
    tourCard.querySelector(".room-tour-say")!.textContent = st.say;
    (tourCard.querySelector(".room-tour-next") as HTMLButtonElement).textContent = i === TOUR.length - 1 ? "Back to reception" : "Next";
    tourCard.style.display = "";
    opts.onTour?.(true);
  };
  const dropTour = () => {
    tourRule = null;
    syncDrawers();
    if (tourAt < 0) return;
    tourAt = -1;
    tourCard.style.display = "none";
    kiroTo.copy(greeterHome);
    opts.onTour?.(false);
  };
  const endTour = () => {
    tourRule = null;
    syncDrawers();
    tourAt = -1;
    tourCard.style.display = "none";
    kiroTo.copy(greeterHome);
    opts.onTour?.(false);
    if (outsideView) enterClinic();
    else glide([...toGround(), [SHOTS.enter, 1.2]]);
    floorY = 0;
  };
  tourButton.addEventListener("click", () => showStop(0));
  tourCard.querySelector(".room-tour-next")!.addEventListener("click", () => (tourAt >= TOUR.length - 1 ? endTour() : showStop(tourAt + 1)));
  tourCard.querySelector(".room-tour-end")!.addEventListener("click", endTour);
  enterClinic = () => {
    floorY = 0;
    outsideView = false;
    overviewOn = false;
    userPosed = false;
    // Walk up the path to the door, through the open doorway, then turn to reception (cut with reduced motion).
    const d = doorPoint;
    const legs: [Pose, number][] = [
      [{ position: { x: d.x, y: 1.65, z: d.z + 2.6 }, target: { x: d.x, y: 1.45, z: d.z - 4 } }, 1.2],
      [{ position: { x: d.x, y: 1.65, z: d.z - 1.2 }, target: { x: d.x - 1, y: 1.4, z: d.z - 5 } }, 1.0],
      [SHOTS.enter, 1.0],
    ];
    glide(legs); // a wheel or drag mid-walk would stop it in the doorway: glide locks input until it ends
    opts.onEnter?.();
  };
  const shown = (o: THREE.Object3D | null): boolean => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
  const blockers: THREE.Object3D[] = [];
  const loadBlockers = () => {
    if (blockers.length || !villaGroup) return;
    villaGroup.traverse((o) => { if ((o as THREE.Mesh).isMesh) blockers.push(o); });
    for (const { mesh } of sides) blockers.push(mesh);
  };
  // In the reception the visitor stands and looks round (drag turns the head, wheel walks).
  const indoors = () => shotName === "lobby" && !outsideView && !overviewOn;
  const walkFrom = new THREE.Vector3(), walkDir = new THREE.Vector3();
  /** Walk `step` metres, stopping 0.45 m before any visible wall, desk or prop on the way. */
  // Walking follows the floor (Sena, 24 Nov: "let us go upstairs too"): the walk is cut into short strides;
  // each stride checks for a wall at step, waist and eye height above the current floor, then a ray down
  // finds the floor under the new spot. A stair tread (27 cm) is low enough to step onto, so the visitor
  // climbs the stairs to the upper floor; stepping off an edge drops to the floor below.
  const EYE = 1.65;
  let floorY = 0;
  const down = new THREE.Vector3(0, -1, 0);
  const floorUnder = (x: number, z: number, from: number): number | undefined => {
    ray.set(walkFrom.set(x, from, z), down);
    ray.far = from + 1;
    return ray.intersectObjects(blockers, false).find((h) => shown(h.object))?.point.y;
  };
  const walk = (p: Pose, step: number): Pose => {
    loadBlockers();
    walkDir.set(p.target.x - p.position.x, 0, p.target.z - p.position.z);
    if (walkDir.lengthSq() < 1e-8) return p;
    walkDir.normalize().multiplyScalar(Math.sign(step));
    const strides = Math.ceil(Math.abs(step) / 0.15);
    let x = p.position.x, z = p.position.z, floor = floorY;
    for (let i = 0; i < strides; i++) {
      const blocked = [0.5, 1.0, 1.6].some((h) => {
        ray.set(walkFrom.set(x, floor + h, z), walkDir);
        ray.far = 0.15 + 0.3;
        return !!ray.intersectObjects(blockers, false).find((hit) => shown(hit.object));
      });
      if (blocked) break;
      const nx = x + walkDir.x * 0.15, nz = z + walkDir.z * 0.15;
      const f = floorUnder(nx, nz, floor + 0.6);
      if (f === undefined) break;
      // Stay inside the villa: the open front door is a way in, not a way to wander the garden in this mode.
      if (villaBox && !villaBox.containsPoint(walkFrom.set(nx, f + EYE, nz))) break;
      x = nx; z = nz; floor = f;
    }
    const dy = floor + EYE - p.position.y;
    floorY = floor;
    return { position: { x, y: floor + EYE, z }, target: { x: p.target.x + (x - p.position.x), y: p.target.y + dy, z: p.target.z + (z - p.position.z) } };
  };
  const collide = (target: THREE.Vector3) => {
    if (!userPosed || outsideView || overviewOn || !villaGroup || indoors()) return;
    loadBlockers();
    rayFrom.copy(target);
    rayDir.subVectors(camera.position, target);
    const dist = rayDir.length();
    if (dist < 1e-3) return;
    ray.set(rayFrom, rayDir.divideScalar(dist));
    ray.far = dist;
    const hit = ray.intersectObjects(blockers, false).find((h) => shown(h.object));
    if (hit) camera.position.copy(rayFrom).addScaledVector(rayDir, Math.max(0.15, hit.distance - 0.3));
  };
  const smoothLook = new THREE.Vector3();
  let lookInit = false;
  const applyPose = (p: Pose) => {
    current = p;
    camera.position.copy(toVec(p.position));
    camera.position.x += sway.x * 0.04;
    camera.position.y -= sway.y * 0.02;
    const t = toVec(p.target);
    collide(t);
    // Soft turns: the gaze eases toward the look-at point instead of snapping (off with reduced motion).
    if (reduced || !lookInit) { smoothLook.copy(t); lookInit = true; } else smoothLook.lerp(t, 0.16);
    camera.lookAt(smoothLook);
  };
  applyPose(current);

  // Look around (design 12.12): drag orbits, wheel and pinch zoom, no pan, no inertia. Every step is
  // clamped (orbit.ts). A drag cancels a glide in progress. Panels stop their own pointer-down and wheel.
  const pointers = new Map<number, { x: number; y: number }>();
  let pinch = 0;
  const orbitable = () => insideBox(current.position);
  const setPose = (p: Pose) => {
    if (nowSec() < walkInUntil) return;
    userPosed = true;
    current = p;
    move = holdAt(p, nowSec());
  };
  const pinchDistance = () => {
    const [a, b] = [...pointers.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };
  const onDown = (e: PointerEvent) => {
    if ((e.pointerType === "mouse" && e.button !== 0) || !orbitable()) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try {
      host.setPointerCapture(e.pointerId);
    } catch {
      /* capture is only a convenience */
    }
    setPose(current);
    if (pointers.size === 2) pinch = pinchDistance();
  };
  const onDrag = (e: PointerEvent) => {
    const prev = pointers.get(e.pointerId);
    if (!prev) return;
    const next = { x: e.clientX, y: e.clientY };
    pointers.set(e.pointerId, next);
    if (pointers.size === 1) setPose(indoors() ? lookPose(current, next.x - prev.x, next.y - prev.y) : dragPose(current, next.x - prev.x, next.y - prev.y));
    else if (pointers.size === 2) {
      const d = pinchDistance();
      if (pinch > 0 && d > 0) setPose(zoomPose(current, pinch / d));
      pinch = d;
    }
  };
  const onUp = (e: PointerEvent) => {
    pointers.delete(e.pointerId);
    pinch = pointers.size === 2 ? pinchDistance() : 0;
  };
  const onWheel = (e: WheelEvent) => {
    if (!orbitable()) return;
    e.preventDefault();
    setPose(indoors() ? walk(current, -Math.max(-1, Math.min(1, e.deltaY / 120)) * 0.6) : zoomPose(current, wheelFactor(e.deltaY)));
  };
  host.style.touchAction = "none";
  host.addEventListener("pointerdown", onDown);
  host.addEventListener("pointermove", onDrag);
  host.addEventListener("pointerup", onUp);
  host.addEventListener("pointercancel", onUp);
  host.addEventListener("wheel", onWheel, { passive: false });

  const entrance = createEntrance();
  const portraits = createPortraitMaker();

  const resize = () => {
    const w = Math.max(1, host.clientWidth);
    const h = Math.max(1, host.clientHeight);
    renderer.setSize(w, h, false);
    css.setSize(w, h);
    camera.aspect = w / h;
    camera.fov = fovFor(w / h);
    camera.updateProjectionMatrix();
  };
  const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : undefined;
  ro?.observe(host);
  resize();

  let raf = 0;
  let running = false;
  let lastCrowd = 0;
  const nowSec = () => performance.now() / 1000;
  const frame = () => {
    raf = requestAnimationFrame(frame);
    const now = nowSec();
    const insideNow = shotName !== "lobby" || indoors();
    applyNight(insideNow, insideNow !== lastInside); // the indoor fill switches at once when going in or out
    if (nightSky.visible) nightSky.position.copy(camera.position); // the sky travels with the eye, like a sky dome
    lastInside = insideNow;
    const k = reduced ? 1 : 0.1;
    sway.x = reduced ? 0 : sway.x + (sway.tx - sway.x) * k;
    sway.y = reduced ? 0 : sway.y + (sway.ty - sway.y) * k;
    for (const who of ["doctor", "patient"] as const) {
      lean[who] = reduced ? 0 : lean[who] + (leanTarget[who] - lean[who]) * 0.1;
      anchors[who].rotation.x = lean[who];
    }
    if (path) {
      const k = Math.min(1, (now - path.start) / path.dur), e = easeSine(k);
      const a = path.eye.getPointAt(e), b = path.look.getPointAt(e);
      const p: Pose = { position: { x: a.x, y: a.y, z: a.z }, target: { x: b.x, y: b.y, z: b.z } };
      move = holdAt(p, now);
      if (k >= 1) path = null;
    }
    applyPose(poseAt(move, now));
    // Belt and braces: once inside, the camera never leaves the building, whatever the input.
    if (indoors() && !path && moveDone(move, now) && villaBox && !villaBox.containsPoint(camera.position)) {
      villaBox.clampPoint(camera.position, camera.position);
      current = { position: { x: camera.position.x, y: camera.position.y, z: camera.position.z }, target: current.target };
    }
    // Indoors the lens widens to a human eye's field (Sena: "the lobby is too small to turn round in"): the
    // 30 degree lens frames the exam room panels, but inside the reception it felt like a corridor.
    const fovTarget = indoors() ? INDOOR_FOV : CAMERA_FOV;
    if (Math.abs(camera.fov - fovTarget) > 0.05) {
      camera.fov = reduced ? fovTarget : camera.fov + (fovTarget - camera.fov) * 0.08;
      camera.updateProjectionMatrix();
    }
    // The door opens inward once the visitor goes in and closes again when they step back outside.
    const doorTarget = outsideView && tourAt < 0 ? 0 : 1.45;
    doorAngle = reduced ? doorTarget : doorAngle + (doorTarget - doorAngle) * 0.06;
    for (const { hinge, side } of doorLeaves) hinge.rotation.y = -side * doorAngle;
    // Zoomed up to the door or into the building from outside: walk in through the door, not into a wall.
    if (outsideView && userPosed && !overviewOn && shotName === "lobby" && villaBox && (villaBox.containsPoint(camera.position) || camera.position.distanceTo(doorPoint) < 4.5)) enterClinic();
    const showDoor = tourAt < 0 && outsideView && !overviewOn && shotName === "lobby" && !!villaBox;
    if (showDoor) {
      projected.copy(doorPoint).project(camera);
      const r = host.getBoundingClientRect();
      // Only when the door can be seen: a wall or a corner of the house in between hides the button (Sena).
      if (++doorCheck % 8 === 0) {
        loadBlockers();
        walkDir.subVectors(doorPoint, camera.position);
        const far = walkDir.length();
        ray.set(camera.position, walkDir.normalize());
        ray.far = far;
        const hit = ray.intersectObjects(blockers, false).find((h) => shown(h.object));
        doorSeen = !hit || hit.distance > far - 0.9;
      }
      const on = doorSeen && projected.z < 1 && Math.abs(projected.x) < 0.95 && Math.abs(projected.y) < 0.95;
      doorButton.style.display = on ? "" : "none";
      if (on) doorButton.style.transform = `translate(${((projected.x + 1) / 2) * r.width}px, ${((1 - projected.y) / 2) * r.height}px) translate(-50%, -100%)`;
    } else doorButton.style.display = "none";
    const firstRule = [...warnedRules].sort()[0];
    if (wideUntilWarn && firstRule && shotName === "live") {
      wideUntilWarn = false; // the first warning: move in from the wide arrival to the close live shot
      if (!userPosed && !path) move = startMove(current, "live", now, reduced);
    }
    const showRule = !!firstRule && drawerGlow.has(firstRule) && (shotName === "live" || shotName === "note");
    ruleButton.style.display = showRule ? "" : "none";
    if (!showRule) atRule = false;
    else ruleButton.textContent = atRule ? "Back to the visit" : `See rule ${firstRule} in the Rule Room`;
    if (navRule && (shotName !== "lobby" || tourAt >= 0)) { navRule = null; syncDrawers(); }
    showRuleCard(path ? undefined : atRule ? firstRule : navRule ?? undefined); // once the camera has arrived at the drawer
    // The fired rule's drawer slides out of the wall and breathes, with a warm light on it (Sena, 4 Dec: "the
    // room should matter more"): the one rule that decided the warning is the thing in the room you look at.
    const focusPlate = atRule && firstRule ? drawerGlow.get(firstRule) : navRule ? drawerGlow.get(navRule) : undefined;
    for (const plate of drawerGlow.values()) {
      const base = plate.userData.baseX as number;
      // The drawer comes out as a solid box whose back stays in the cabinet (Sena, 4 Dec: "the yellow is in
      // the air"): a thin plate slid forward read as floating, so the box grows in depth instead of moving.
      const was = (plate.userData.out as number | undefined) ?? 0;
      const next = was + ((plate === focusPlate ? 0.28 : 0) - was) * 0.12;
      plate.userData.out = next;
      plate.scale.set((0.05 + next) / 0.05, 1, 1);
      plate.position.x = base - next / 2;
      const pulse = plate === focusPlate && !reduced ? 1.03 + Math.sin(now * 3) * 0.02 : 1;
      plate.scale.y = pulse; plate.scale.z = pulse;
    }
    if (focusPlate) ruleLight.position.set(focusPlate.position.x - 0.9, focusPlate.position.y + 0.4, focusPlate.position.z);
    ruleLight.intensity += ((focusPlate ? 6 : 0) - ruleLight.intensity) * 0.1;
    const showWaiting = shotName === "lobby" && !!villaBox && !!opts.onPatientChosen;
    const tagsOn = showWaiting && tourAt < 0 && indoors() && floorY < 1 && !path && moveDone(move, now);
    // Name cards side by side, never on top of each other (Sena, 4 Dec): cards that would overlap are
    // pushed apart along x, and the row stays centred over the patients.
    const placed: { w: (typeof waiting)[number]; x: number; y: number; half: number }[] = [];
    const r = host.getBoundingClientRect();
    for (const w of waiting) {
      w.fig.visible = showWaiting;
      if (!tagsOn) { w.tag.style.display = "none"; continue; }
      projected.copy(w.fig.position).setY(w.head).project(camera);
      const on = projected.z < 1 && Math.abs(projected.x) < 0.95 && Math.abs(projected.y) < 0.95;
      w.tag.style.display = on ? "" : "none";
      if (on) placed.push({ w, x: ((projected.x + 1) / 2) * r.width, y: ((1 - projected.y) / 2) * r.height, half: (w.tag.offsetWidth || 110) / 2 });
    }
    placed.sort((p, q) => p.x - q.x);
    const before = placed.reduce((t, p) => t + p.x, 0);
    for (let i = 1; i < placed.length; i++) {
      const min = placed[i - 1]!.x + placed[i - 1]!.half + placed[i]!.half + 8;
      if (placed[i]!.x < min) placed[i]!.x = min;
    }
    const shift = placed.length ? (before - placed.reduce((t, p) => t + p.x, 0)) / placed.length : 0;
    for (const p of placed) p.w.tag.style.transform = `translate(${p.x + shift}px, ${p.y}px) translate(-50%, -100%)`;
    const navOn = tourAt < 0 && indoors() && !!villaBox;
    roomNav.style.display = navOn ? "" : "none";
    story.style.display = "none"; // Kiro says this in the welcome line instead (Sena, 4 Dec: "text everywhere")
    if (host.parentElement) host.parentElement.dataset.room = navOn ? roomAt : "";
    const hitsOn = navOn && roomAt === "Rule Room" && !path && shotName === "lobby";
    const hr = host.getBoundingClientRect();
    for (const { id, hit } of drawerHits) {
      const plate = drawerGlow.get(id)!;
      if (!hitsOn) { hit.style.display = "none"; continue; }
      const p = plate.userData.baseX as number;
      projected.set(p, plate.position.y + 0.23, plate.position.z - 0.33).project(camera);
      const x0 = ((projected.x + 1) / 2) * hr.width, y0 = ((1 - projected.y) / 2) * hr.height, z0 = projected.z;
      projected.set(p, plate.position.y - 0.23, plate.position.z + 0.33).project(camera);
      const x1 = ((projected.x + 1) / 2) * hr.width, y1 = ((1 - projected.y) / 2) * hr.height;
      if (z0 > 1 || projected.z > 1) { hit.style.display = "none"; continue; }
      hit.style.display = "";
      hit.dataset.on = navRule === id ? "1" : "0";
      Object.assign(hit.style, { left: `${Math.min(x0, x1)}px`, top: `${Math.min(y0, y1)}px`, width: `${Math.abs(x1 - x0)}px`, height: `${Math.abs(y1 - y0)}px` });
    }
    if (navOn) for (const b of roomNav.children) (b as HTMLElement).dataset.on = b.textContent === roomAt ? "1" : "0";
    const showStair: boolean = false; // single floor: no stairs (Sena, 4 Dec)
    if (showStair) {
      stairButton.textContent = floorY > 1 ? "Downstairs" : "Upstairs";
      projected.copy(stairPoint).setY(floorY > 1 ? UP + 1.2 : 2.2).project(camera);
      const r = host.getBoundingClientRect();
      const on = projected.z < 1 && Math.abs(projected.x) < 0.95 && Math.abs(projected.y) < 0.95;
      stairButton.style.display = on ? "" : "none";
      if (on) stairButton.style.transform = `translate(${((projected.x + 1) / 2) * r.width}px, ${((1 - projected.y) / 2) * r.height}px) translate(-50%, -100%)`;
    } else stairButton.style.display = "none";
    const es = entrance.sample(now);
    applyEntrance(anchors, es);
    panels.setSeated(es.visible && es.sit >= 0.99); // the record projects once the patient has sat down
    panels.tick(now, camera);
    cutaway();
    // Standing in the reception the ceiling stays (Sena: "why can I see upstairs from here"); it lifts only for
    // the doll's-house views of the exam room. The upstairs doctor and patient show only with the upper floor.
    const ceiling = outsideView || indoors();
    for (const r of villaRoofs) r.visible = ceiling;
    for (const u of upstairs) u.visible = ceiling;
    const inExam = roomAt === "Exam room" && tourAt < 0 && indoors() && shotName === "lobby";
    if (examFront) examFront.visible = shotName === "lobby" && !overviewOn && !inExam;
    examStart.style.display = inExam && !path && !!opts.onPatientChosen ? "" : "none";
    const kiroLine = navOn && shotName === "lobby" && !path ? KIRO_SAYS[roomAt] : undefined;
    kiroSay.style.display = kiroLine ? "" : "none";
    if (!kiroLine) kiroSay.dataset.room = "";
    else {
      // Karaoke, like the lobby subtitle (Sena, 4 Dec: "the word being said should turn yellow"): the whole line
      // is shown, the word Kiro is saying is yellow, timed from the voice's own transcript when it has one.
      kiroSay.dataset.room = roomAt;
      const words = kiroLine.split(" ");
      let at: number;
      const playing = !!roomVoice && !roomVoice.paused && !roomVoice.ended;
      if (reduced) at = words.length;
      else if (playing && roomWords && roomWords.length === words.length) {
        const ms = roomVoice!.currentTime * 1000;
        at = 0;
        while (at + 1 < roomWords.length && roomWords[at + 1]![0] <= ms) at++;
      } else if (roomVoice?.ended) at = words.length;
      else {
        const dur = roomVoice && Number.isFinite(roomVoice.duration) && roomVoice.duration > 0 ? roomVoice.duration : words.length * 0.33;
        at = Math.min(words.length, Math.floor(((now - kiroSayFrom) / dur) * words.length));
      }
      const key = `${roomAt}:${at}`;
      const p = kiroSay.querySelector("p")!;
      if (p.dataset.k !== key) {
        p.dataset.k = key;
        p.innerHTML = "";
        words.forEach((w, i) => {
          const sp = document.createElement("span");
          sp.className = i < at ? "said" : i === at ? "now" : "next";
          sp.textContent = (i ? " " : "") + w;
          p.appendChild(sp);
        });
      }
    }
    if (greeterHome.lengthSq() > 0) greeter.position.lerp(kiroTo, reduced ? 1 : 0.05);
    glowMat.emissiveIntensity = reduced ? 0.55 : 0.4 + 0.3 * (0.5 + 0.5 * Math.sin(now * 3.2));
    const showTour = !kiroLine && tourAt < 0 && indoors() && floorY < 1 && !path && moveDone(move, now) && greeterHome.lengthSq() > 0;
    if (showTour) {
      projected.copy(greeter.position).setY(greeter.position.y + 2.6).project(camera);
      const r = host.getBoundingClientRect();
      const on = projected.z < 1 && Math.abs(projected.x) < 0.95 && Math.abs(projected.y) < 0.95;
      tourButton.style.display = on ? "" : "none";
      if (on) tourButton.style.transform = `translate(${((projected.x + 1) / 2) * r.width}px, ${((1 - projected.y) / 2) * r.height}px) translate(-50%, -100%)`;
    } else tourButton.style.display = "none";
    // Kiro floats like the WRAITH ghosts: lifted off the floor, a slow bob and sway, leaning into travel.
    // A ghost greets the first person walking within 2 m, at most once every 9 s; the person answers.
    const walkers = crowd.members().filter((m) => m.kind === "person" && m.moving);
    for (const gh of gardenGhosts) {
      if (reduced || (gh.hiAgain ?? 0) > now) continue;
      const near = walkers.find((m) => Math.hypot(m.position.x - gh.g.position.x, m.position.z - gh.g.position.z) < 2);
      if (!near) continue;
      gh.hiUntil = now + 2.5; gh.hiAgain = now + 9;
      gh.to = Math.atan2(near.position.x - gh.g.position.x, near.position.z - gh.g.position.z);
      say("Hi!", gh.g.position, 2.35 * gh.g.scale.y, now + 2.5);
      const id = near.id;
      crowdDriver.wave(id, performance.now() / 1000 + 2.6);
      say("Hi! 👋", new THREE.Vector3(near.position.x, 0, near.position.z), 2.15, now + 2.8, () => {
        const m = crowd.members().find((o) => o.id === id);
        return m ? new THREE.Vector3(m.position.x, 0, m.position.z) : undefined;
      });
    }
    for (let i = sayBubbles.length - 1; i >= 0; i--) {
      const b = sayBubbles[i]!;
      const p = b.follow?.();
      if (p) b.s.position.set(p.x, b.y, p.z);
      if (now > b.until || (b.follow && !p)) { scene.remove(b.s); b.s.material.map?.dispose(); b.s.material.dispose(); sayBubbles.splice(i, 1); }
    }
    const dt = Math.min(0.1, now - (lastJobTick || now));
    lastJobTick = now;
    for (const gh of gardenGhosts) {
      if (reduced) continue;
      if (gh.job === "garden") {
        const [px, py] = PLANTS[gh.leg % PLANTS.length]!;
        const goal = new THREE.Vector3(VILLA_X(px) + 0.8, 0, VILLA_Z(py) + 0.6);
        const d = goal.clone().sub(gh.g.position).setY(0);
        if (gh.wait > 0) {
          gh.wait -= dt;
          gh.g.rotation.y = Math.atan2(VILLA_X(px) - gh.g.position.x, VILLA_Z(py) - gh.g.position.z);
          gh.g.rotation.x = 0.18 * Math.sin(Math.min(1, (3.5 - gh.wait) / 0.4) * Math.PI / 2); // leans over the plant
          if (gh.wait <= 0) { gh.leg++; gh.g.rotation.x = 0; }
        } else if (d.length() < 0.08) gh.wait = 3.5;
        else { const step = Math.min(d.length(), 0.7 * dt); gh.g.position.addScaledVector(d.normalize(), step); gh.g.rotation.y = Math.atan2(d.x, d.z); }
      } else if (gh.job && now > (gh.nextLine ?? now + gh.phase)) {
        gh.nextLine = now + 9 + gh.phase;
        const text = gh.job === "book" ? "📅 Booked!" : gh.job === "chat" ? "…" : gh.job === "read" ? "📖" : "";
        if (text) say(text, gh.g.position, 2.3 * gh.g.scale.y, now + 2.4);
      }
    }
    for (const gh of gardenGhosts) {
      const b = gh.g.children[0]!;
      const t = now + gh.phase;
      const greeting = (gh.hiUntil ?? 0) > now;
      if (gh.roam && !reduced) { gh.g.position.set(gh.home.x + Math.cos(t * 0.12) * gh.roam, 0, gh.home.z + Math.sin(t * 0.12) * gh.roam); gh.g.rotation.y = -t * 0.12; }
      else if (gh.job === "garden" && !greeting) { /* the gardener faces where it walks or the plant it waters */ }
      else gh.g.rotation.y = greeting && gh.to !== undefined ? gh.to : Math.atan2(camera.position.x - gh.g.position.x, camera.position.z - gh.g.position.z) * 0.5 + Math.sin(t * 0.4) * 0.3;
      if (gh.sit !== undefined) { // seated: the sheet rests on the bench, only a slow breath; faces the pool like the bench
        b.position.set(0, gh.sit / gh.g.scale.y - (gh.g.userData.hem as number) + (reduced ? 0 : Math.sin(t * 1.1) * 0.008), 0);
        if (!greeting) gh.g.rotation.y = Math.PI;
      } else b.position.set(reduced ? 0 : Math.sin(t * 0.7) * 0.08, reduced ? 0.3 : 0.3 + Math.sin(t * 1.3) * 0.14, 0);
      b.rotation.z = reduced ? 0 : Math.sin(t * 0.9) * 0.06;
      const arms = b.userData.arms as THREE.Object3D[] | undefined; // the hat ghost waves while it strolls
      if (arms && !reduced) arms.forEach((a, i) => (a.rotation.z = (i ? -1 : 1) * (0.5 + Math.sin(t * (greeting ? 12 : 3) + i) * (greeting ? 0.7 : 0.4))));
      if (greeting && !arms) b.rotation.z = Math.sin(t * 10) * 0.18; // no arms: a happy wiggle instead of a wave
      const typing = b.userData.typing as THREE.Object3D[] | undefined; // quick little thumb taps
      if (typing && !reduced) typing.forEach((a, i) => (a.rotation.x = Math.max(0, Math.sin(t * 14 + i * 1.7)) * 0.12));
    }
    blink(greeter.children[0]!, now, 0);
    for (const gh of gardenGhosts) blink(gh.g.children[0]!, now, gh.phase);
    if (!reduced) halloween.update(now);
    if (poolSound && poolArmed) {
      const d = camera.position.distanceTo(poolAt);
      // Indoors the walls keep the pool out (Sena, 4 Dec: "is that water I keep hearing?").
      const v = indoors() ? 0 : d <= 3 ? 1 : d >= 12 ? 0 : 1 - (d - 3) / 9;
      poolSound.volume = Math.min(1, v * v * 0.6);
    }
    const body = greeter.children[0]!;
    if (reduced) body.position.set(0, 0.35, 0);
    else {
      body.position.set(Math.sin(now * 0.7) * 0.1, 0.35 + Math.sin(now * 1.3) * 0.16, 0);
      kiroVel.subVectors(kiroTo, greeter.position);
      body.rotation.z = Math.sin(now * 0.9) * 0.06;
      body.rotation.x = Math.min(0.25, kiroVel.length() * 0.08);
    }
    // Arms with a purpose (Sena: "point at itself when it says I am Kiro; the arms should not wave aimlessly"):
    // at rest they hang at the sides; while Kiro talks they lift a little and stay calm; on a cue word one
    // gesture plays for about a second and a half (open arms, a hand to its chest, pointing, a raised palm).
    talkK += ((kiroTalking ? 1 : 0) - talkK) * (reduced ? 1 : 0.1);
    const kiroArms = body.userData.kiroArms as THREE.Group[] | undefined;
    if (kiroArms) {
      const age = kiroGestureNow ? now - kiroGestureNow.t : 99;
      const w = age < 0.3 ? age / 0.3 : age < 1.3 ? 1 : age < 1.7 ? 1 - (age - 1.3) / 0.4 : 0;
      const ease = w * w * (3 - 2 * w);
      kiroArms.forEach((arm, i) => {
        const side = i ? 1 : -1;
        // rest, or the calm talking pose
        let z = side * (0.25 + talkK * 0.25), x = -talkK * 0.15; // tucked in at rest, so the logo silhouette holds
        const g = kiroGestureNow?.g;
        if (ease > 0 && g) {
          let gz = z, gx = x;
          if (g === "open") { gz = side * 1.45; gx = -0.35; } // both arms open: welcome
          else if (g === "self" && i === 1) { gz = -0.35; gx = -1.35; } // one hand to its own chest
          else if (g === "point" && i === 0) { gz = side * 1.5; gx = -0.25; } // arm out toward the waiting area
          else if (g === "palm" && i === 1) { gz = side * 0.35; gx = -2.0; } // palm raised: hold up a card
          z += (gz - z) * ease;
          x += (gx - x) * ease;
        }
        arm.rotation.z = z;
        arm.rotation.x = x;
      });
    }
    // Mouth and body with the voice: the loudness opens the mouth and gives a small squash and stretch, so you
    // can see and feel Kiro speak. With no analyser reading (older browser, no audio), a speaking rhythm.
    const live = now - kiroLevelAt < 0.25;
    const level = live ? kiroLevel : talkK > 0.5 ? 0.35 + 0.3 * Math.abs(Math.sin(now * 11)) * Math.abs(Math.sin(now * 3.7)) : 0;
    mouthK += (level - mouthK) * 0.45;
    const mouth = body.userData.mouth as THREE.Mesh | undefined;
    if (mouth) {
      mouth.visible = talkK > 0.05; // a small smile for the whole line, wider on loud words
      mouth.scale.y = 0.035 + mouthK * 0.11; // half a disc: the visible height is half of this
      mouth.scale.x = 0.08 - mouthK * 0.01;
    }
    if (!reduced) body.scale.set(1 - mouthK * 0.025, 1 + mouthK * 0.04, 1);
    if (!reduced && talkK > 0.01) body.rotation.x += talkK * 0.05 * Math.sin(now * 6.5);
    greeter.rotation.y = Math.atan2(camera.position.x - greeter.position.x, camera.position.z - greeter.position.z);
    if (shotName === "lobby") {
      crowd.tick(Math.min(0.25, Math.max(0, now - lastCrowd)), true);
      crowdDriver.sync();
    }
    lastCrowd = now;
    syncHoles();
    renderer.render(scene, camera);
    cssCamera.copy(camera);
    cssCamera.position.multiplyScalar(CSS_SCALE);
    cssCamera.updateMatrixWorld();
    css.render(cssScene, cssCamera);
    opts.onFrame?.(performance.now());
    // Load the villa after the first frame is on screen, so it never delays start-up (12.15).
    if (!villaStarted) {
      villaStarted = true;
      void villa.start();
    }
  };
  const run = () => {
    if (running) return;
    running = true;
    if (poolSound && poolArmed) { try { void poolSound.play()?.catch(() => undefined); } catch { /* no sound here */ } }
    raf = requestAnimationFrame(frame);
  };
  const pause = () => {
    if (!running) return;
    running = false;
    cancelAnimationFrame(raf);
    poolSound?.pause();
    opts.onPause?.();
  };
  const onVisibility = () => (document.hidden ? pause() : run());
  document.addEventListener("visibilitychange", onVisibility);
  if (!document.hidden) run();

  return {
    setShot(shot, reducedMotion) {
      reduced = reducedMotion;
      crowd.setReduced(reducedMotion);
      if (shot === "lobby" && shotName !== "lobby") crowd.reset(); // back to idle: small starting arrangement
      const arriving = shot === "live" && shotName === "lobby"; // the patient walks in: start wide
      wideUntilWarn = arriving;
      shotName = shot;
      crowdDriver.sync();
      showStatus();
      // Idle opens outside the villa; the reception shot comes after "Enter the clinic" (setView("enter")).
      outsideView = shot === "lobby";
      overviewOn = false;
      userPosed = false;
      path = null;
      dropTour();
      move = startMove(current, shot === "lobby" ? "outside" : arriving ? "arrive" : shot, nowSec(), reducedMotion);
      panels.setShot(shot, reducedMotion);
    },
    setView(view, reducedMotion) {
      reduced = reducedMotion;
      wideUntilWarn = false;
      outsideView = view === "outside";
      overviewOn = view === "overview";
      userPosed = false;
      path = null;
      floorY = 0;
      dropTour();
      atRule = false;
      if (view === "enter") {
        enterClinic(); // the control-bar button walks in through the door too
        return;
      }
      if (view === "outside" || view === "overview") {
        // Walk in from the garden to reception, or step back out; the lobby stays the active shot.
        move = startMove(current, view, nowSec(), reducedMotion);
        return;
      }
      shotName = "live"; // none of the four views is the lobby
      showStatus();
      move = startMove(current, view, nowSec(), reducedMotion);
      panels.setShot("live", reducedMotion); // none of the four views is the note shot
    },
    portrait: (patientId) => portraits.portraitFor(patientId),
    setModel(model, reducedMotion) {
      reduced = reducedMotion;
      crowd.setReduced(reducedMotion);
      entrance.sync(model.patient, nowSec(), reducedMotion);
      applyEntrance(anchors, entrance.sample(nowSec()));
      panels.setModel(model, reducedMotion);
      warnedRules = new Set(model.firedRules.filter((id) => /^R\d\d$/.test(id)));
      syncDrawers();
      leanTarget = { doctor: model.activeSpeaker === "doctor" ? 0.07 : 0, patient: model.activeSpeaker === "patient" ? 0.07 : 0 };
    },
    setKiroTalking(on: boolean) {
      kiroTalking = on;
      // Kiro is in the picture while it talks (Sena, 4 Dec): from the desk it floats to the front left of
      // the hall, between the camera and the waiting patients, and stays there for the conversation.
      if (on && tourAt < 0 && roomAt === "Reception" && shotName === "lobby" && greeterHome.lengthSq() > 0) kiroTo.set(VILLA_X(-0.95), 0, VILLA_Z(4.4));
    },
    setKiroLevel(level: number) {
      kiroLevel = level;
      kiroLevelAt = nowSec();
    },
    kiroGesture(g) {
      if (g === "exam" || g === "rules" || g === "patients") {
        if (!indoors() || tourAt >= 0) return;
        // Look in through each room's door while Kiro names it, then back at the waiting patients.
        glide([[g === "exam" ? PV(-3.7, EYE, VILLA_Z(8.3), -8.2, 1.2, VILLA_Z(10.6)) : g === "rules" ? PV(3.0, EYE, VILLA_Z(10), 9.4, 1.45, VILLA_Z(9.25)) : SHOTS.enter, 1.6]]);
        return;
      }
      kiroGestureNow = { g, t: nowSec() };
    },
    setNight(on: boolean) {
      night = on;
      if (reduced) applyNight(shotName !== "lobby" || indoors(), true);
    },
    lookAtPatients() {
      if (!indoors()) return;
      glide([[PV(0, EYE, VILLA_Z(5.5), 0, 1.1, VILLA_Z(11.3)), 1]]);
    },
    startTour() {
      if (tourAt < 0 && greeterHome.lengthSq() > 0) showStop(0);
    },
    slots: panels.slots,
    css3d: { scene: cssScene, element: css.domElement },
    anchors,
    canvas,
    dispose() {
      pause();
      document.removeEventListener("visibilitychange", onVisibility);
      ro?.disconnect();
      host.removeEventListener("pointermove", onPointer);
      host.removeEventListener("pointerdown", onDown);
      host.removeEventListener("pointermove", onDrag);
      host.removeEventListener("pointerup", onUp);
      host.removeEventListener("pointercancel", onUp);
      host.removeEventListener("wheel", onWheel);
      panels.dispose();
      villa.dispose();
      crowdDriver.dispose();
      if (villaGroup) disposeVilla(villaGroup);
      statusLine.remove();
      doorButton.remove();
      stairButton.remove();
      for (const w of waiting) w.tag.remove();
      tourButton.remove();
      ruleButton.remove();
      tourCard.remove();
      disposeProps(scene);
      host.removeEventListener("pointerdown", armPool);
      window.removeEventListener("keydown", armPool);
      poolSound?.pause();
      catcher.geometry.dispose();
      (catcher.material as THREE.Material).dispose();
      envTarget.dispose();
      renderer.dispose();
      canvas.remove();
      css.domElement.remove();
    },
  };
}

/** Kiro the greeter: a soft purple ghost with a wavy hem, two eyes and a glow, built in code (Claude Code). */
function buildGreeter(tint = 0x8b5cf6, glow = true): THREE.Group {
  // Kiro as the Kiro logo (kiroFigure.ts); the body floats like before, the arms and mouth move with its voice.
  const { group, body } = buildKiroFigure(0.98, 1.1, tint);
  if (glow) { const light = new THREE.PointLight(0xa78bfa, 1.2, 3, 2); light.position.set(0, 1.6, 0.6); body.add(light); } // garden ghosts skip the light (one shadow light rule, 11.16)
  return group;
}

type GhostKind = "tall" | "round" | "tiny" | "hat" | "phone";
type GhostJob = "garden" | "chat" | "read" | "book";

/**
 * Garden ghosts (Claude Code, Sena 26 Nov: "different from Kiro and from each other"): each has its own
 * body shape, eyes and one accessory, in a soft colour; none carries Kiro's purple glow.
 */
function buildGardenGhost(kind: GhostKind): THREE.Group {
  const spec = {
    tall: { color: 0xe6fbf6, tint: 0x5eead4, r: 0.26, top: 2.0, hem: 1.05, waves: 5, eye: "bright" }, // open eyes (Sena: the closed ones looked asleep)
    round: { color: 0xfff1f3, tint: 0xfb7185, r: 0.38, top: 1.55, hem: 0.95, waves: 8, eye: "big" },
    tiny: { color: 0xfffbea, tint: 0xfacc15, r: 0.24, top: 1.35, hem: 0.98, waves: 6, eye: "dot" },
    hat: { color: 0xeef2ff, tint: 0x818cf8, r: 0.3, top: 1.75, hem: 1.0, waves: 7, eye: "dot" },
    phone: { color: 0xf0fdf4, tint: 0x4ade80, r: 0.29, top: 1.6, hem: 0.98, waves: 6, eye: "down" },
  }[kind];
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  g.userData.hem = spec.hem; // the bottom of the sheet, so a seated ghost can rest it on a bench
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= 16; i++) { const a = (i / 16) * Math.PI / 2; pts.push(new THREE.Vector2(Math.sin(a) * spec.r, spec.top + Math.cos(a) * spec.r)); }
  pts.push(new THREE.Vector2(spec.r * 1.04, (spec.top + spec.hem) / 2), new THREE.Vector2(spec.r * 1.08, spec.hem));
  const lathe = new THREE.LatheGeometry(pts, 40);
  const pos = lathe.attributes.position!;
  for (let i = 0; i < pos.count; i++) if (pos.getY(i) < spec.hem + 0.01) pos.setY(i, spec.hem + Math.sin(Math.atan2(pos.getZ(i), pos.getX(i)) * spec.waves) * 0.045);
  lathe.computeVertexNormals();
  const skin = new THREE.MeshPhysicalMaterial({ color: spec.color, emissive: spec.tint, emissiveIntensity: 0.22, roughness: 0.4, clearcoat: 0.5, transparent: true, opacity: 0.93, side: THREE.DoubleSide });
  body.add(new THREE.Mesh(lathe, skin));
  body.userData.skin = skin; // night mode brightens its glow
  const ink = new THREE.MeshBasicMaterial({ color: 0x2a1b4d });
  const eyeY = spec.top + 0.02, eyeZ = spec.r * 0.9;
  const eyes: THREE.Object3D[] = [];
  body.userData.eyes = eyes;
  for (const sx of [-1, 1]) {
    if (spec.eye === "sleepy") {
      const e = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.008, 6, 12, Math.PI), ink); // closed, smiling eyes
      e.position.set(sx * spec.r * 0.35, eyeY, eyeZ); e.rotation.z = Math.PI; body.add(e);
    } else if (spec.eye === "down") { // looking down at the phone
      const e = new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 8), ink);
      e.scale.set(1, 0.6, 0.5); e.position.set(sx * spec.r * 0.3, eyeY - 0.05, eyeZ); body.add(e); eyes.push(e);
    } else {
      const big = spec.eye === "big", bright = spec.eye === "bright";
      const e = new THREE.Mesh(new THREE.SphereGeometry(big ? 0.055 : bright ? 0.042 : 0.035, 14, 10), ink);
      e.scale.set(0.85, 1.15, 0.5); e.position.set(sx * spec.r * 0.33, eyeY, eyeZ); body.add(e); eyes.push(e);
      if (big || bright) { const shine = new THREE.Mesh(new THREE.SphereGeometry(0.015, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff })); shine.position.set(sx * spec.r * 0.33 + 0.015, eyeY + 0.02, eyeZ + 0.03); body.add(shine); }
    }
  }
  const mat = (c: number) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6 });
  if (kind === "tall") { // a knitted shawl over the shoulders (Sena: "one wears a shawl")
    const shawlM = new THREE.MeshStandardMaterial({ color: 0xc2410c, roughness: 0.85, side: THREE.DoubleSide });
    const drape = new THREE.Mesh(new THREE.CylinderGeometry(spec.r * 1.02, spec.r * 1.32, 0.34, 28, 1, true), shawlM);
    drape.position.y = spec.top - spec.r * 0.75; body.add(drape);
    const knot = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), shawlM); knot.position.set(0, spec.top - spec.r * 0.62, spec.r * 1.05); body.add(knot);
    for (const sx of [-1, 1]) { const end = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.22, 0.02), shawlM); end.position.set(sx * 0.05, spec.top - spec.r * 0.62 - 0.13, spec.r * 1.07); end.rotation.z = sx * 0.25; body.add(end); }
  }
  if (kind === "round") { // rosy cheeks and round glasses (Sena: "another one with glasses")
    for (const sx of [-1, 1]) { const c = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 8), new THREE.MeshBasicMaterial({ color: 0xfda4af })); c.scale.set(1, 0.6, 0.3); c.position.set(sx * spec.r * 0.55, eyeY - 0.08, spec.r * 0.82); body.add(c); }
    const frameM = mat(0x1f2937);
    for (const sx of [-1, 1]) { const rim = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.011, 8, 24), frameM); rim.position.set(sx * spec.r * 0.33, eyeY, eyeZ + 0.04); body.add(rim); }
    const bridge = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, spec.r * 0.66 - 0.15, 6), frameM); bridge.rotation.z = Math.PI / 2; bridge.position.set(0, eyeY + 0.02, eyeZ + 0.045); body.add(bridge);
    // an open book held low in front: two tilted pages and a coloured cover
    const book = new THREE.Group(); book.position.set(0, spec.top - 0.5, spec.r + 0.14); book.rotation.x = -0.9; body.add(book);
    for (const sx of [-1, 1]) { const page = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.16, 0.006), new THREE.MeshStandardMaterial({ color: 0xfffbeb, roughness: 0.9 })); page.position.x = sx * 0.062; page.rotation.y = sx * -0.25; book.add(page); }
    const cover = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.17, 0.004), mat(0x9d174d)); cover.position.z = -0.008; book.add(cover);
  }
  if (kind === "tiny") { // a little lantern on a stick
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.42, 6), mat(0x6b4f2a)); stick.position.set(spec.r + 0.12, spec.hem + 0.25, 0.05); stick.rotation.z = -0.3; body.add(stick);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.06, 14, 10), new THREE.MeshStandardMaterial({ color: 0xfff3c4, emissive: 0xfbbf24, emissiveIntensity: 1.4 })); lamp.position.set(spec.r + 0.2, spec.hem + 0.05, 0.05); body.add(lamp);
  }
  if (kind === "hat") { // a Halloween witch hat (Sena, for Kiroween): wide brim, bent cone, orange band
    const felt = new THREE.MeshStandardMaterial({ color: 0x3b1f5c, roughness: 0.85 });
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.025, 32), felt);
    brim.position.y = spec.top + spec.r * 0.78; body.add(brim);
    const cone = new THREE.Group(); cone.position.y = spec.top + spec.r * 0.78; body.add(cone);
    const lower = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.17, 0.26, 24), felt); lower.position.y = 0.13; cone.add(lower);
    const upper = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.24, 24), felt); upper.position.set(0.04, 0.36, 0); upper.rotation.z = -0.45; cone.add(upper);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.168, 0.172, 0.05, 24), new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.6 }));
    band.position.y = 0.04; cone.add(band);
    const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.045, 0.01), new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.6, roughness: 0.3 }));
    buckle.position.set(0, 0.04, 0.172); cone.add(buckle);
    const arms: THREE.Object3D[] = [];
    for (const sx of [-1, 1]) {
      const pivot = new THREE.Group(); pivot.position.set(sx * spec.r * 0.95, spec.top - 0.35, 0);
      const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.04, 0.16, 4, 8), skin); arm.position.set(sx * 0.09, -0.02, 0); arm.rotation.z = sx * 1.2;
      pivot.add(arm); body.add(pivot); arms.push(pivot);
    }
    body.userData.arms = arms;
  }
  if (kind === "phone") { // arms holding a phone, thumbs tapping out a message (Sena)
    const phone = new THREE.Group(); phone.position.set(0, spec.top - 0.42, spec.r + 0.17); phone.rotation.x = -0.55;
    phone.add(new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.2, 0.014), mat(0x111827)));
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.095, 0.17), new THREE.MeshBasicMaterial({ color: 0x86efac }));
    screen.position.z = 0.008; phone.add(screen);
    for (let i = 0; i < 3; i++) { const line = new THREE.Mesh(new THREE.PlaneGeometry(i === 2 ? 0.04 : 0.07, 0.012), new THREE.MeshBasicMaterial({ color: 0x14532d })); line.position.set(-0.01, 0.05 - i * 0.03, 0.009); phone.add(line); }
    body.add(phone);
    const arms: THREE.Object3D[] = [];
    for (const sx of [-1, 1]) {
      const pivot = new THREE.Group(); pivot.position.set(sx * spec.r * 0.9, spec.top - 0.32, 0.05);
      const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.038, 0.2, 4, 8), skin); arm.position.set(-sx * 0.08, -0.06, 0.12); arm.rotation.set(1.1, 0, sx * 0.9);
      pivot.add(arm); body.add(pivot); arms.push(pivot);
    }
    body.userData.typing = arms;
  }
  return g;
}

/**
 * Blink (Sena, 26 Nov: "eyes that open and close, so they feel alive"): each ghost closes its eyes for
 * 0.13 s at its own rhythm of about 3 to 5 s, sometimes twice in a row. Off with reduced motion.
 */
function blink(body: THREE.Object3D, now: number, phase: number): void {
  const eyes = body.userData.eyes as THREE.Object3D[] | undefined;
  if (!eyes?.length) return;
  const period = 3.2 + (phase % 1.8);
  const t = (now + phase * 7) % period;
  const shut = t < 0.13 || (phase % 1 > 0.6 && t > 0.3 && t < 0.42);
  for (const e of eyes) {
    const base = (e.userData.openY as number | undefined) ?? (e.userData.openY = e.scale.y);
    e.scale.y = shut ? base * 0.12 : base;
  }
}
