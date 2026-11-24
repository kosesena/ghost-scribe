// Crowd scheduler (design 12.16; Req 11.26 to 11.28). Pure: no three import, no DOM, no clock of its own.
// The caller passes elapsed seconds to tick(); a seed makes every run repeatable. The crowd never reads or
// writes the visit store, the record or a patient name: members are anonymous ids.
import type { Vec3 } from "./shots";

export interface BenchSeat {
  position: Vec3;
  /** Yaw in radians (three.js: 0 faces +z) of a person seated here. */
  facing: number;
}
/** Where things are in lobby coordinates (world space). Built from villa.glb nodes or from the coded lobby. */
export interface AnchorTable {
  gate: Vec3;
  /** path_0 to path_n. Each point joins the nearest earlier point (or the gate), so a branch is allowed. */
  path: Vec3[];
  benches: BenchSeat[];
  pets: Vec3[];
  door: Vec3;
}

export type CrowdKind = "person" | "cat" | "dog";
export type CrowdPhase = "arriving" | "walking" | "sitting" | "leaving" | "called";
export interface CrowdMember {
  id: string;
  kind: CrowdKind;
  /** Pets only: the id of the person who brought them. */
  owner?: string;
  phase: CrowdPhase;
  position: Vec3;
  /** Yaw in radians, 0 faces +z. */
  heading: number;
  /** Metres walked so far: drives the leg swing. */
  stride: number;
  /** True while the member moves this tick (walking legs); a called person standing up is not moving. */
  moving: boolean;
}

export const CROWD = {
  maxPeople: 4,
  maxAnimals: 4,
  arriveEvery: [6, 12] as const,
  sitFor: [25, 60] as const,
  petChance: 1 / 3,
  walkSpeed: 1.1,
  /** A pet trails its owner by this many metres. */
  petLag: 0.6,
  calledStand: 0.5,
  calledWalk: 1.5,
};

export interface Crowd {
  /** Advance by dt seconds. New arrivals spawn only when idle is true and Begin has not been pressed. */
  tick(dt: number, idle: boolean): void;
  members(): CrowdMember[];
  /** Begin was pressed: stop spawning and call the person who has sat longest. Returns their id or null. */
  begin(): string | null;
  /** Back to the small starting arrangement (two seated, one pet) and spawning on again. */
  reset(seed?: number): void;
  /** Swap the anchor table (villa swapped in): every member snaps to the matching spot of the new table. */
  retarget(table: AnchorTable): void;
  /** Reduced motion: fixed arrangement, no ticks, the called person is simply removed. */
  setReduced(reduced: boolean): void;
}

// ---- small helpers -------------------------------------------------------------------------------------

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const ground = (p: Vec3): Vec3 => ({ x: p.x, y: 0, z: p.z });
const dist2 = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.z - b.z);
const yawTo = (a: Vec3, b: Vec3) => Math.atan2(b.x - a.x, b.z - a.z);

// ---- the walking network -------------------------------------------------------------------------------

interface Network {
  /** Node 0 is the gate; node i + 1 is path_i. */
  nodes: Vec3[];
  parent: number[];
}
function buildNetwork(t: AnchorTable): Network {
  const nodes = [t.gate, ...t.path].map(ground);
  const parent = [-1];
  for (let i = 1; i < nodes.length; i++) {
    let best = 0;
    for (let j = 1; j < i; j++) if (dist2(nodes[i]!, nodes[j]!) < dist2(nodes[i]!, nodes[best]!)) best = j;
    parent.push(best);
  }
  return { nodes, parent };
}
function nearestNode(n: Network, p: Vec3): number {
  let best = 0;
  for (let i = 1; i < n.nodes.length; i++) if (dist2(n.nodes[i]!, p) < dist2(n.nodes[best]!, p)) best = i;
  return best;
}
function chain(n: Network, to: number): number[] {
  const out: number[] = [];
  for (let i = to; i >= 0; i = n.parent[i]!) out.push(i);
  return out.reverse();
}
/** Nodes from a to b through the tree. */
function treePath(n: Network, a: number, b: number): number[] {
  const ca = chain(n, a), cb = chain(n, b);
  let k = 0;
  while (k < ca.length && k < cb.length && ca[k] === cb[k]) k++;
  return [...ca.slice(k - 1).reverse(), ...cb.slice(k)];
}

interface Route {
  pts: Vec3[];
  cum: number[];
  length: number;
}
function makeRoute(raw: Vec3[]): Route {
  const pts: Vec3[] = [];
  for (const p of raw) {
    const q = ground(p);
    if (!pts.length || dist2(pts[pts.length - 1]!, q) > 1e-6) pts.push(q);
  }
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1]! + dist2(pts[i - 1]!, pts[i]!));
  return { pts, cum, length: cum[cum.length - 1]! };
}
/** Gate to a target: down the tree to the nearest node, then a straight spur. */
function arrivalRoute(n: Network, target: Vec3): Route {
  return makeRoute([...chain(n, nearestNode(n, target)).map((i) => n.nodes[i]!), target]);
}
/** Seat to the door: spur back to the tree, along it, then a spur to the door. */
function doorRoute(n: Network, from: Vec3, door: Vec3): Route {
  const path = treePath(n, nearestNode(n, from), nearestNode(n, door)).map((i) => n.nodes[i]!);
  return makeRoute([from, ...path, door]);
}
function pointAt(r: Route, d: number): { pos: Vec3; heading: number } {
  const x = Math.min(Math.max(d, 0), r.length);
  if (r.pts.length < 2) return { pos: r.pts[0] ?? { x: 0, y: 0, z: 0 }, heading: 0 };
  let i = 1;
  while (i < r.pts.length - 1 && r.cum[i]! < x) i++;
  const a = r.pts[i - 1]!, b = r.pts[i]!;
  const len = r.cum[i]! - r.cum[i - 1]!;
  const f = len > 0 ? (x - r.cum[i - 1]!) / len : 1;
  return { pos: { x: a.x + (b.x - a.x) * f, y: 0, z: a.z + (b.z - a.z) * f }, heading: yawTo(a, b) };
}

/** Every segment a member may stand on: tree edges plus the spurs to benches, pet spots and the door. */
export function networkSegments(t: AnchorTable): [Vec3, Vec3][] {
  const n = buildNetwork(t);
  const segs: [Vec3, Vec3][] = [];
  for (let i = 1; i < n.nodes.length; i++) segs.push([n.nodes[n.parent[i]!]!, n.nodes[i]!]);
  for (const p of [...t.benches.map((b) => b.position), ...t.pets, t.door]) {
    const g = ground(p);
    segs.push([n.nodes[nearestNode(n, g)]!, g]);
  }
  return segs;
}
/** Distance in the ground plane from a point to the walking network. Used by the tests. */
export function distanceToNetwork(t: AnchorTable, p: Vec3): number {
  let best = Infinity;
  for (const [a, b] of networkSegments(t)) {
    const dx = b.x - a.x, dz = b.z - a.z;
    const l2 = dx * dx + dz * dz;
    const f = l2 === 0 ? 0 : Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.z - a.z) * dz) / l2));
    best = Math.min(best, Math.hypot(p.x - (a.x + dx * f), p.z - (a.z + dz * f)));
  }
  return best;
}

// ---- the scheduler -------------------------------------------------------------------------------------

interface Mem {
  id: string;
  kind: CrowdKind;
  owner?: string;
  phase: CrowdPhase;
  /** Arrival route (gate to seat or pet spot) and the distance along it. */
  route: Route;
  dist: number;
  /** Bench index for people, pet spot index for animals. */
  slot: number;
  timer: number;
  sitSince: number;
  heading: number;
  stride: number;
  moving: boolean;
  /** Called person: route seat to door, distance along it and stage. */
  calledRoute?: Route;
  calledDist: number;
  stage: "standing" | "walking";
  /** The owner was called away; the pet stays and settles. */
  orphan: boolean;
  dead: boolean;
}

const STEP = 0.1;

export function createCrowd(initial: AnchorTable, seed: number, opts: { reduced?: boolean } = {}): Crowd {
  let table = initial;
  let net = buildNetwork(table);
  let rng = mulberry32(seed);
  let reduced = opts.reduced ?? false;
  let mems: Mem[] = [];
  let spawning = true;
  let clock = 0;
  let nextArrival = 0;
  let counter = 0;
  const between = (r: readonly [number, number]) => r[0] + (r[1] - r[0]) * rng();

  const isPerson = (m: Mem) => m.kind === "person";
  const live = () => mems.filter((m) => !m.dead);
  const seatTaken = (m: Mem) => m.phase !== "leaving" && m.phase !== "called";

  function freeBench(): number {
    const used = new Set(live().filter((m) => isPerson(m) && seatTaken(m)).map((m) => m.slot));
    const free = table.benches.map((_, i) => i).filter((i) => !used.has(i));
    return free.length ? free[Math.floor(rng() * free.length)]! : -1;
  }
  function freePetSpot(near: Vec3): number {
    const used = new Set(live().filter((m) => !isPerson(m) && m.phase !== "leaving").map((m) => m.slot));
    let best = -1;
    table.pets.forEach((p, i) => {
      if (!used.has(i) && (best < 0 || dist2(p, near) < dist2(table.pets[best]!, near))) best = i;
    });
    return best;
  }
  function makePerson(slot: number): Mem {
    return { id: `p${++counter}`, kind: "person", phase: "arriving", route: arrivalRoute(net, table.benches[slot]!.position), dist: 0, slot, timer: 0, sitSince: 0, heading: 0, stride: 0, moving: true, calledDist: 0, stage: "standing", orphan: false, dead: false };
  }
  function makePet(owner: Mem, spot: number): Mem {
    const kind: CrowdKind = rng() < 0.5 ? "cat" : "dog";
    return { id: `${kind[0]}${++counter}`, kind, owner: owner.id, phase: "arriving", route: arrivalRoute(net, table.pets[spot]!), dist: 0, slot: spot, timer: 0, sitSince: 0, heading: 0, stride: 0, moving: true, calledDist: 0, stage: "standing", orphan: false, dead: false };
  }
  function sit(m: Mem): void {
    m.dist = m.route.length;
    m.phase = "sitting";
    m.moving = false;
    m.sitSince = clock;
    if (isPerson(m)) {
      m.timer = between(CROWD.sitFor);
      m.heading = table.benches[m.slot]!.facing;
    } else {
      const owner = mems.find((o) => o.id === m.owner);
      const seat = owner ? table.benches[owner.slot]?.position : undefined;
      if (seat) m.heading = yawTo(table.pets[m.slot]!, seat);
    }
  }
  function spawn(): void {
    const people = live().filter(isPerson).length;
    const animals = live().length - people;
    if (people >= CROWD.maxPeople) return;
    const bench = freeBench();
    if (bench < 0) return;
    const person = makePerson(bench);
    mems.push(person);
    if (rng() < CROWD.petChance && animals < CROWD.maxAnimals) {
      const spot = freePetSpot(table.benches[bench]!.position);
      if (spot >= 0) mems.push(makePet(person, spot));
    }
  }

  function walk(m: Mem, dt: number, rate: number): void {
    const before = m.dist;
    m.dist = Math.min(m.route.length, m.dist + rate * dt);
    m.stride += m.dist - before;
    m.moving = true;
  }
  function stepPerson(m: Mem, dt: number): void {
    switch (m.phase) {
      case "arriving":
      case "walking": {
        walk(m, dt, CROWD.walkSpeed);
        if (m.dist >= m.route.length) sit(m);
        else m.phase = m.route.cum[1] !== undefined && m.dist < m.route.cum[1] && m.route.pts.length > 2 ? "arriving" : "walking";
        break;
      }
      case "sitting":
        m.timer -= dt;
        if (m.timer <= 0) {
          m.phase = "leaving";
          m.moving = true;
        }
        break;
      case "leaving": {
        const before = m.dist;
        m.dist = Math.max(0, m.dist - CROWD.walkSpeed * dt);
        m.stride += before - m.dist;
        if (m.dist <= 0) m.dead = true;
        break;
      }
      case "called":
        if (m.stage === "standing") {
          m.timer -= dt;
          if (m.timer <= 0) m.stage = "walking";
        } else {
          const r = m.calledRoute!;
          const before = m.calledDist;
          m.calledDist = Math.min(r.length, m.calledDist + (r.length / CROWD.calledWalk) * dt);
          m.stride += m.calledDist - before;
          m.moving = true;
          if (m.calledDist >= r.length) m.dead = true;
        }
        break;
    }
  }
  function stepPet(m: Mem, dt: number): void {
    const found = mems.find((o) => o.id === m.owner);
    const owner = found && !found.dead ? found : undefined;
    if (!owner && !m.orphan) {
      m.dead = true;
      return;
    }
    if (m.phase === "arriving" || m.phase === "walking") {
      let target = m.route.length;
      if (owner && !m.orphan && (owner.phase === "arriving" || owner.phase === "walking")) target = Math.max(m.dist, owner.dist - CROWD.petLag);
      const before = m.dist;
      m.dist = Math.min(target, m.route.length, m.dist + CROWD.walkSpeed * 1.3 * dt);
      m.stride += m.dist - before;
      m.moving = m.dist > before;
      m.phase = "walking";
      if (m.dist >= m.route.length) sit(m);
    } else if (m.phase === "sitting") {
      if (owner && owner.phase === "leaving") {
        m.phase = "leaving";
        m.moving = true;
      }
    } else if (m.phase === "leaving") {
      const before = m.dist;
      m.dist = Math.max(0, m.dist - CROWD.walkSpeed * 1.2 * dt);
      m.stride += before - m.dist;
      if (m.dist <= 0) m.dead = true;
    }
  }

  function step(dt: number, idle: boolean): void {
    clock += dt;
    for (const m of mems) if (isPerson(m)) stepPerson(m, dt);
    for (const m of mems) if (!isPerson(m)) stepPet(m, dt);
    mems = mems.filter((m) => !m.dead);
    if (idle && spawning) {
      nextArrival -= dt;
      if (nextArrival <= 0) {
        spawn();
        nextArrival = between(CROWD.arriveEvery);
      }
    }
  }

  function start(newSeed?: number): void {
    if (newSeed !== undefined) rng = mulberry32(newSeed);
    mems = [];
    spawning = true;
    nextArrival = between(CROWD.arriveEvery);
    const order = table.benches.map((_, i) => i);
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [order[i], order[j]] = [order[j]!, order[i]!];
    }
    const people = order.slice(0, Math.min(2, order.length)).map((slot) => {
      const p = makePerson(slot);
      sit(p);
      p.sitSince = clock - between([0, 20]);
      mems.push(p);
      return p;
    });
    const spot = people[0] ? freePetSpot(table.benches[people[0].slot]!.position) : -1;
    if (people[0] && spot >= 0) {
      const pet = makePet(people[0], spot);
      sit(pet);
      mems.push(pet);
    }
  }
  start();

  return {
    tick(dt, idle) {
      if (reduced || !(dt > 0)) return;
      let left = dt;
      while (left > 0) {
        const s = Math.min(STEP, left);
        step(s, idle);
        left -= s;
      }
    },
    members() {
      return mems.map((m): CrowdMember => {
        let pos: Vec3, heading: number;
        if (m.phase === "called") {
          const r = m.calledRoute!;
          const at = pointAt(r, m.stage === "standing" ? 0 : m.calledDist);
          pos = at.pos;
          heading = m.stage === "standing" ? m.heading : at.heading;
        } else if (m.phase === "sitting") {
          pos = pointAt(m.route, m.route.length).pos;
          heading = m.heading;
        } else {
          const at = pointAt(m.route, m.dist);
          pos = at.pos;
          // Leaving walks the arrival route backwards: turn the heading round.
          heading = m.phase === "leaving" ? at.heading + Math.PI : at.heading;
        }
        const out: CrowdMember = { id: m.id, kind: m.kind, phase: m.phase, position: pos, heading, stride: m.stride, moving: m.moving && m.phase !== "sitting" && !(m.phase === "called" && m.stage === "standing") };
        if (m.owner) out.owner = m.owner;
        return out;
      });
    },
    begin() {
      spawning = false;
      const sitting = mems.filter((m) => isPerson(m) && m.phase === "sitting");
      if (!sitting.length) return null;
      const chosen = sitting.reduce((a, b) => (b.sitSince < a.sitSince ? b : a));
      for (const m of mems) if (m.owner === chosen.id) m.orphan = true;
      if (reduced) {
        chosen.dead = true;
      } else {
        chosen.phase = "called";
        chosen.stage = "standing";
        chosen.timer = CROWD.calledStand;
        chosen.calledDist = 0;
        chosen.moving = false;
        chosen.calledRoute = doorRoute(net, table.benches[chosen.slot]!.position, table.door);
      }
      const id = chosen.id;
      mems = mems.filter((m) => !m.dead);
      return id;
    },
    reset(newSeed) {
      start(newSeed);
    },
    retarget(next) {
      table = next;
      net = buildNetwork(next);
      for (const m of mems) {
        const frac = m.route.length > 0 ? m.dist / m.route.length : 1;
        if (isPerson(m)) {
          m.slot = m.slot % Math.max(1, next.benches.length);
          m.route = arrivalRoute(net, next.benches[m.slot]!.position);
          if (m.phase === "sitting") m.heading = next.benches[m.slot]!.facing;
          if (m.calledRoute) {
            const cf = m.calledRoute.length > 0 ? m.calledDist / m.calledRoute.length : 0;
            m.calledRoute = doorRoute(net, next.benches[m.slot]!.position, next.door);
            m.calledDist = cf * m.calledRoute.length;
          }
        } else {
          m.slot = m.slot % Math.max(1, next.pets.length);
          m.route = arrivalRoute(net, next.pets[m.slot]!);
        }
        m.dist = m.phase === "sitting" ? m.route.length : frac * m.route.length;
      }
    },
    setReduced(r) {
      if (r === reduced) return;
      reduced = r;
      if (r) start();
    },
  };
}
