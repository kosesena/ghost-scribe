// Proves: 9.16 (live shot fits every panel at 1280x720 with text of at least 14 px on screen; Req 11.4)
// Uses three's own camera projection, so it checks the plan in layout.ts independently of its math.
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { BACK_WALL_Z, CSS_SCALE, HEAD_Y, LIVE, LOBBY_SIGN, MIN_SCREEN_TEXT_PX, NOTE_SHEET, PANEL_FONT_PX, PEOPLE_Z, REF_VIEWPORT, SEAT_X, fovFor, project, type LivePanel } from "../client/room/layout";
import { LOBBY_OFFSET_X, SHOTS } from "../client/room/shots";
import { NOTE_FONT_PX, ROOM_CSS, snapTranscript } from "../client/room/slots";

interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Billboarded panels turn to face the camera; the screens stay flat on their walls. */
const BILLBOARD: Record<LivePanel, boolean> = { wall: false, warning: true, bubbleDoctor: true, bubblePatient: true };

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

  it("puts the one wall screen flush on the back wall, under the ceiling and clear of the side walls", () => {
    const w = LIVE.wall;
    expect(w.tilt).toBe(0); // flush: not turned toward the camera
    expect(w.center.z).toBeGreaterThan(BACK_WALL_Z);
    expect(w.center.z - BACK_WALL_Z).toBeLessThan(0.05); // a hair in front of the glass, no gap
    expect(w.center.y + w.world.h / 2).toBeLessThan(3.3);
    expect(w.world.w).toBeLessThan(6.8);
    expect("record" in LIVE).toBe(false); // no second screen, no floating record card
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

  it("scrolls the transcript to the top of the nearest turn", () => {
    const rowH = 60;
    const lis = [0, 1, 2, 3, 4].map((i) => ({ getBoundingClientRect: () => ({ top: i * rowH - ol.scrollTop }) }));
    const ol = {
      scrollHeight: rowH * 5,
      clientHeight: 130,
      scrollTop: 0,
      getBoundingClientRect: () => ({ top: 0 }),
      querySelectorAll: () => lis,
    };
    const slot = { querySelector: () => ol } as unknown as HTMLElement;
    snapTranscript(slot);
    expect(ol.scrollTop).toBe(170); // end offset 170; nearest turn top is 180, clamped to the end
    ol.scrollTop = 0;
    ol.scrollHeight = rowH * 5 + 20; // end offset 190: nearest turn top is 180
    snapTranscript(slot);
    expect(ol.scrollTop).toBe(180);
    ol.scrollTop = 500; // stale position: result does not depend on it
    snapTranscript(slot);
    expect(ol.scrollTop).toBe(180);
  });

  // Sena, 24 Nov: idle opens outside the villa and "Enter the clinic" walks in to reception, so the lobby
  // shot now frames the villa's reception (villa.glb: slat wall at z -6.95, desk front at z -4.25, top 1.1 m)
  // instead of the coded lobby. Claude Code rewrote these two tests for the new geometry.
  it("frames the villa reception: slat wall and desk fit at 1280x720", () => {
    const O = LOBBY_OFFSET_X;
    void O;
    // Reception in the villa (villa.blend, Blender y -> world z = 9.65 - y, x + 6.5): desk at x -2.25, slats at x -3.38.
    const pts: Array<[string, number, number, number]> = [
      ["slat wall middle", -3.38 + 6.5, 1.4, 9.65 - 2.6],
      ["slat wall far top", -3.38 + 6.5, 2.6, 9.65 - 4.0],
      ["desk near top", -2.25 + 6.5, 1.1, 9.65 - 1.3],
      ["desk far top", -2.25 + 6.5, 1.1, 9.65 - 3.9],
    ];
    const out = pts.filter(([, x, y, z]) => {
      const p = project(SHOTS.lobby, { x, y, z });
      return !(p.x >= 0 && p.x <= REF_VIEWPORT.w && p.y >= 0 && p.y <= REF_VIEWPORT.h);
    });
    expect(out.map((p) => p[0])).toEqual([]);
  });

  it("keeps the lobby card small, on screen, and clear of the reception desk", () => {
    expect(LOBBY_SIGN.world.w).toBeLessThan(1.3);
    expect(LOBBY_SIGN.world.h).toBeLessThan(0.8);
    const c = LOBBY_SIGN.center;
    const corners = [-1, 1].flatMap((sx) => [-1, 1].map((sy) => project(SHOTS.lobby, { x: c.x + (sx * LOBBY_SIGN.world.w) / 2, y: c.y + (sy * LOBBY_SIGN.world.h) / 2, z: c.z })));
    for (const p of corners) {
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.x).toBeLessThanOrEqual(REF_VIEWPORT.w);
      expect(p.y).toBeGreaterThanOrEqual(0);
      expect(p.y).toBeLessThanOrEqual(REF_VIEWPORT.h);
    }
    // The desk's centre front stays visible beside the card.
    const desk = project(SHOTS.lobby, { x: -2.25 + 6.5, y: 1.1, z: 9.65 - 2.6 });
    const cx = corners.map((p) => p.x), cy = corners.map((p) => p.y);
    const covered = desk.x > Math.min(...cx) && desk.x < Math.max(...cx) && desk.y > Math.min(...cy) && desk.y < Math.max(...cy);
    expect(covered).toBe(false);
  });

  // Sena, 24 Nov: no card at reception, just Kiro's greeting floating in the hall. The blank-card problem
  // was a headless-Chrome artefact (checked in a real browser), so the card no longer needs to be opaque.
  it("gives the lobby greeting a transparent, backdrop-filter-free, own-layer style", () => {
    const rules = [...ROOM_CSS.matchAll(/(^|\n)([^{}\n]*\.room-lobby\s*\{[^}]*\})/g)].map((m) => m[2]!);
    const card = rules.filter((r) => /^\.room-lobby\s*\{/.test(r.trim())).join(";");
    expect(card).toMatch(/background:\s*transparent/i);
    expect(card).toMatch(/(-webkit-)?backdrop-filter:\s*none/);
    expect(card).not.toMatch(/backdrop-filter:\s*(?!none)/);
    expect(card).toMatch(/will-change:\s*transform/);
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
        const q = project(shot, p.center);
        const onScreen = q.x >= 0 && q.x <= REF_VIEWPORT.w && q.y >= 0 && q.y <= REF_VIEWPORT.h;
        if (onScreen && q.depth > 0 && q.depth < 12) expect(q.depth * CSS_SCALE).toBeGreaterThan(300);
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
