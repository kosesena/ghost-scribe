// Proves: 9.16 (live shot fits every panel at 1280x720 with text of at least 14 px on screen; Req 11.4)
// Uses three's own camera projection, so it checks the plan in layout.ts independently of its math.
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { BACK_WALL_Z, CSS_SCALE, HEAD_Y, LIVE, LOBBY_SIGN, MIN_SCREEN_TEXT_PX, NOTE_SHEET, PANEL_FONT_PX, PEOPLE_Z, REF_VIEWPORT, SEAT_X, fovFor, project, type LivePanel } from "../client/room/layout";
import { SHOTS } from "../client/room/shots";
import { NOTE_FONT_PX, TRANSCRIPT_LINE_PX, snapTranscript } from "../client/room/slots";

interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Billboarded panels turn to face the camera; the screens stay flat on their walls. */
const BILLBOARD: Record<LivePanel, boolean> = { wall: false, record: false, warning: true, bubbleDoctor: true, bubblePatient: true };

function camera(vw: number, vh: number) {
  const cam = new THREE.PerspectiveCamera(fovFor(vw / vh), vw / vh, 0.1, 100);
  const p = SHOTS.live;
  cam.position.set(p.position.x, p.position.y, p.position.z);
  cam.lookAt(p.target.x, p.target.y, p.target.z);
  cam.updateMatrixWorld(true);
  return cam;
}

function screenRect(cam: THREE.PerspectiveCamera, name: LivePanel, vw: number, vh: number) {
  const p = LIVE[name];
  const right = new THREE.Vector3(1, 0, 0);
  const up = new THREE.Vector3(0, 1, 0);
  if (BILLBOARD[name]) {
    right.applyQuaternion(cam.quaternion);
    up.applyQuaternion(cam.quaternion);
  } else {
    up.applyAxisAngle(right, p.tilt);
  }
  const c = new THREE.Vector3(p.center.x, p.center.y, p.center.z);
  const corner = (sx: number, sy: number) => {
    const v = c.clone().addScaledVector(right, (sx * p.world.w) / 2).addScaledVector(up, (sy * p.world.h) / 2).project(cam);
    return { x: ((v.x + 1) / 2) * vw, y: ((1 - v.y) / 2) * vh };
  };
  const tl = corner(-1, 1), tr = corner(1, 1), bl = corner(-1, -1), br = corner(1, -1);
  const rect: Rect = {
    x0: Math.min(tl.x, bl.x),
    x1: Math.max(tr.x, br.x),
    y0: Math.min(tl.y, tr.y),
    y1: Math.max(bl.y, br.y),
  };
  // Smallest on-screen size of one CSS pixel, from the shortest edge in each direction.
  const sx = Math.min(tr.x - tl.x, br.x - bl.x) / p.px.w;
  const sy = Math.min(bl.y - tl.y, br.y - tr.y) / p.px.h;
  return { rect, textPx: PANEL_FONT_PX * Math.min(sx, sy) };
}

const overlap = (a: Rect, b: Rect) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
const names = Object.keys(LIVE) as LivePanel[];

describe("live shot framing (Req 11.4)", () => {
  for (const [vw, vh] of [
    [REF_VIEWPORT.w, REF_VIEWPORT.h],
    [1920, 1080 - 56],
    [1280, 1024 - 56],
    [1600, 900 - 56],
  ] as const) {
    describe(`${vw}x${vh + 56}`, () => {
      const cam = camera(vw, vh);
      const rects = Object.fromEntries(names.map((n) => [n, screenRect(cam, n, vw, vh)]));

      it("keeps every panel inside the viewport", () => {
        const out = names.filter((n) => {
          const r = rects[n]!.rect;
          return !(r.x0 >= 0 && r.y0 >= 0 && r.x1 <= vw && r.y1 <= vh);
        });
        expect(out).toEqual([]);
      });

      it("shows panel text at 14 px or larger", () => {
        const small = names.filter((n) => rects[n]!.textPx < MIN_SCREEN_TEXT_PX).map((n) => `${n}: ${rects[n]!.textPx.toFixed(1)} px`);
        expect(small).toEqual([]);
      });

      it("does not overlap panels with each other or with the heads", () => {
        const heads = [-SEAT_X, SEAT_X].map((x) => {
          const pts = [
            [x - 0.15, HEAD_Y + 0.17],
            [x + 0.15, HEAD_Y - 0.15],
          ].map(([hx, hy]) => new THREE.Vector3(hx, hy, PEOPLE_Z).project(cam)).map((v) => ({ x: ((v.x + 1) / 2) * vw, y: ((1 - v.y) / 2) * vh }));
          return { x0: pts[0]!.x, y0: pts[0]!.y, x1: pts[1]!.x, y1: pts[1]!.y };
        });
        const hits: string[] = [];
        for (let i = 0; i < names.length; i++) {
          for (let j = i + 1; j < names.length; j++) if (overlap(rects[names[i]!]!.rect, rects[names[j]!]!.rect)) hits.push(`${names[i]}/${names[j]}`);
          heads.forEach((h, k) => overlap(rects[names[i]!]!.rect, h) && hits.push(`${names[i]}/head${k}`));
        }
        expect(hits).toEqual([]);
      });
    });
  }

  it("keeps the screens inside the room: wall screen under the ceiling, record screen above the desk", () => {
    const w = LIVE.wall, r = LIVE.record;
    expect(w.center.y + (w.world.h / 2) * Math.cos(w.tilt)).toBeLessThan(3.3);
    expect(w.world.w).toBeLessThan(6.8);
    expect(w.center.z).toBeGreaterThan(BACK_WALL_Z);
    expect(r.center.y - (r.world.h / 2) * Math.cos(r.tilt)).toBeGreaterThan(0.8);
    expect(r.center.z - (r.world.h / 2) * Math.sin(r.tilt)).toBeLessThan(PEOPLE_Z + 0.75); // over the desk top
  });

  it("note sheet and lobby panel fit their own shots with 14 px text", () => {
    for (const [panel, shot] of [
      [NOTE_SHEET, SHOTS.note],
      [LOBBY_SIGN, SHOTS.lobby],
    ] as const) {
      const c = panel.center;
      const l = project(shot, { x: c.x - panel.world.w / 2, y: c.y + panel.world.h / 2, z: c.z });
      const r = project(shot, { x: c.x + panel.world.w / 2, y: c.y - panel.world.h / 2, z: c.z });
      expect(l.x).toBeGreaterThanOrEqual(0);
      expect(l.y).toBeGreaterThanOrEqual(0);
      expect(r.x).toBeLessThanOrEqual(REF_VIEWPORT.w);
      expect(r.y).toBeLessThanOrEqual(REF_VIEWPORT.h);
      expect((PANEL_FONT_PX * (r.x - l.x)) / panel.px.w).toBeGreaterThanOrEqual(MIN_SCREEN_TEXT_PX);
      expect((PANEL_FONT_PX * (r.y - l.y)) / panel.px.h).toBeGreaterThanOrEqual(MIN_SCREEN_TEXT_PX);
    }
  });

  it("note sheet text is at least 14 px on screen at rest, and the sheet fits the note shot", () => {
    const c = NOTE_SHEET.center;
    const l = project(SHOTS.note, { x: c.x - NOTE_SHEET.world.w / 2, y: c.y, z: c.z });
    const r = project(SHOTS.note, { x: c.x + NOTE_SHEET.world.w / 2, y: c.y, z: c.z });
    expect((NOTE_FONT_PX * (r.x - l.x)) / NOTE_SHEET.px.w).toBeGreaterThanOrEqual(MIN_SCREEN_TEXT_PX);
  });

  it("scrolls the transcript in whole lines", () => {
    const ol = { scrollHeight: 1000, clientHeight: 130, scrollTop: 0 };
    const slot = { querySelector: () => ol } as unknown as HTMLElement;
    snapTranscript(slot);
    expect(ol.scrollTop % TRANSCRIPT_LINE_PX).toBe(0);
    expect(ol.scrollTop).toBeGreaterThanOrEqual(870);
  });

  it("leaves most of the live frame to the room: the cards cover under 40 percent of it", () => {
    const cam = camera(REF_VIEWPORT.w, REF_VIEWPORT.h);
    const area = names.map((n) => screenRect(cam, n, REF_VIEWPORT.w, REF_VIEWPORT.h).rect).reduce((a, r) => a + (r.x1 - r.x0) * (r.y1 - r.y0), 0);
    expect(area / (REF_VIEWPORT.w * REF_VIEWPORT.h)).toBeLessThan(0.4);
  });

  it("keeps every CSS3D panel hundreds of CSS pixels from the CSS camera in each shot (CSS_SCALE)", () => {
    const panels = [...names.map((n) => LIVE[n]), NOTE_SHEET, LOBBY_SIGN];
    for (const shot of Object.values(SHOTS)) {
      for (const p of panels) {
        const d = project(shot, p.center).depth;
        if (d > 0 && d < 12) expect(d * CSS_SCALE).toBeGreaterThan(300);
      }
    }
    // Panel elements render near their own pixel size, not shrunk a hundredfold.
    for (const p of panels) expect((p.world.w / p.px.w) * CSS_SCALE).toBeGreaterThan(0.3);
  });

  it("layout.ts projection agrees with three", () => {
    const cam = camera(REF_VIEWPORT.w, REF_VIEWPORT.h);
    const p = { x: 0.7, y: 1.1, z: -0.4 };
    const v = new THREE.Vector3(p.x, p.y, p.z).project(cam);
    const mine = project(SHOTS.live, p);
    expect(mine.x).toBeCloseTo(((v.x + 1) / 2) * REF_VIEWPORT.w, 3);
    expect(mine.y).toBeCloseTo(((1 - v.y) / 2) * REF_VIEWPORT.h, 3);
  });
});
