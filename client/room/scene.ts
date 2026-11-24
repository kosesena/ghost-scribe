// Scene base (design 12.1, 12.4, 12.7, 12.9; Req 11.1, 11.3, 11.16). Loaded only by dynamic import().
// WebGL canvas (aria-hidden) under a CSS3D layer. Panels join the CSS3D layer in task 9.16.
import * as THREE from "three";
import { CSS3DRenderer } from "three/examples/jsm/renderers/CSS3DRenderer.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { buildLobby, buildRoom, disposeProps, type RoomAnchors } from "./props";
import { CAMERA_FOV, SHOTS, moveDone, poseAt, startMove, type CameraMove, type Pose } from "./shots";
import type { ShotName } from "./viewModel";

export interface SceneOptions {
  shot: ShotName;
  reducedMotion: boolean;
  /** Called every rendered frame with performance.now(). Feeds the frame-rate watch. */
  onFrame?: (nowMs: number) => void;
  /** Called when the loop stops (tab hidden), so a watcher can reset. */
  onPause?: () => void;
}

export interface RoomScene {
  setShot(shot: ShotName, reducedMotion: boolean): void;
  /** The element that holds the CSS3D layer; panels (task 9.16) are added to the CSS3D scene. */
  readonly css3d: { scene: THREE.Scene; element: HTMLElement };
  readonly anchors: RoomAnchors;
  readonly canvas: HTMLCanvasElement;
  dispose(): void;
}

const toVec = (v: { x: number; y: number; z: number }) => new THREE.Vector3(v.x, v.y, v.z);

export function start(host: HTMLElement, opts: SceneOptions): RoomScene {
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block";
  host.appendChild(canvas);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

  const css = new CSS3DRenderer();
  css.domElement.style.cssText = "position:absolute;inset:0;pointer-events:none";
  host.appendChild(css.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xe9ece8);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = envTarget.texture;
  scene.environmentIntensity = 0.5;
  pmrem.dispose();

  // Hemisphere fill plus one warm directional light with a soft shadow (12.7).
  scene.add(new THREE.HemisphereLight(0xf4f8ff, 0xcfd6d0, 0.9));
  const sun = new THREE.DirectionalLight(0xfff1dd, 1.6);
  sun.position.set(-4, 7, 5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.radius = 6;
  sun.shadow.normalBias = 0.03;
  Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 20 });
  scene.add(sun);

  const catcher = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ opacity: 0.18 }));
  catcher.rotation.x = -Math.PI / 2;
  catcher.position.y = 0.002;
  catcher.receiveShadow = true;
  scene.add(catcher);

  const { group: room, anchors } = buildRoom();
  scene.add(room, buildLobby());
  const cssScene = new THREE.Scene();

  const camera = new THREE.PerspectiveCamera(CAMERA_FOV, 16 / 9, 0.1, 100);
  let current: Pose = SHOTS[opts.shot];
  let move: CameraMove = startMove(current, opts.shot, 0, true);
  const applyPose = (p: Pose) => {
    current = p;
    camera.position.copy(toVec(p.position));
    camera.lookAt(toVec(p.target));
  };
  applyPose(current);

  const resize = () => {
    const w = Math.max(1, host.clientWidth);
    const h = Math.max(1, host.clientHeight);
    renderer.setSize(w, h, false);
    css.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : undefined;
  ro?.observe(host);
  resize();

  let raf = 0;
  let running = false;
  const nowSec = () => performance.now() / 1000;
  const frame = () => {
    raf = requestAnimationFrame(frame);
    applyPose(poseAt(move, nowSec()));
    renderer.render(scene, camera);
    css.render(cssScene, camera);
    opts.onFrame?.(performance.now());
  };
  const run = () => {
    if (running) return;
    running = true;
    raf = requestAnimationFrame(frame);
  };
  const pause = () => {
    if (!running) return;
    running = false;
    cancelAnimationFrame(raf);
    opts.onPause?.();
  };
  const onVisibility = () => (document.hidden ? pause() : run());
  document.addEventListener("visibilitychange", onVisibility);
  if (!document.hidden) run();

  return {
    setShot(shot, reducedMotion) {
      move = startMove(current, shot, nowSec(), reducedMotion);
    },
    css3d: { scene: cssScene, element: css.domElement },
    anchors,
    canvas,
    dispose() {
      pause();
      document.removeEventListener("visibilitychange", onVisibility);
      ro?.disconnect();
      disposeProps(scene);
      catcher.geometry.dispose();
      (catcher.material as THREE.Material).dispose();
      envTarget.dispose();
      renderer.dispose();
      canvas.remove();
      css.domElement.remove();
    },
  };
}
