// Budget check for the villa model (task 9.36; Req 11.24). Reads the GLB's JSON chunk and reports size,
// triangles, draw calls (mesh primitives) and anchors; exits non-zero when over budget or an anchor is missing.
// usage: npx tsx scripts/check-villa.ts [path]
import { readFileSync, statSync } from "node:fs";

const BUDGET = { bytes: 3 * 1024 * 1024, triangles: 60_000, drawCalls: 40 };
const REQUIRED = ["gate", "villa_door", "path_0", "bench_0", "pet_0"];

interface Gltf {
  meshes?: { primitives: { indices?: number; attributes: Record<string, number>; mode?: number }[] }[];
  accessors?: { count: number }[];
  nodes?: { name?: string; mesh?: number }[];
}

export function readGltfJson(buf: Buffer): Gltf {
  if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error("not a GLB file");
  const len = buf.readUInt32LE(12);
  if (buf.readUInt32LE(16) !== 0x4e4f534a) throw new Error("first chunk is not JSON");
  return JSON.parse(buf.subarray(20, 20 + len).toString("utf8")) as Gltf;
}

export function measure(g: Gltf) {
  let triangles = 0, drawCalls = 0;
  for (const m of g.meshes ?? []) {
    for (const p of m.primitives) {
      drawCalls++;
      if ((p.mode ?? 4) !== 4) continue;
      const count = p.indices !== undefined ? g.accessors![p.indices]!.count : g.accessors![p.attributes.POSITION!]!.count;
      triangles += Math.floor(count / 3);
    }
  }
  const anchors = (g.nodes ?? []).filter((n) => n.mesh === undefined && n.name).map((n) => n.name!);
  return { triangles, drawCalls, anchors };
}

if (process.argv[1]?.endsWith("check-villa.ts")) {
  const path = process.argv[2] ?? "client/public/models/villa.glb";
  const bytes = statSync(path).size;
  const { triangles, drawCalls, anchors } = measure(readGltfJson(readFileSync(path)));
  const missing = REQUIRED.filter((a) => !anchors.includes(a));
  console.log(`${path}: ${(bytes / 1024).toFixed(0)} KB, ${triangles} triangles, ${drawCalls} draw calls, ${anchors.length} anchors`);
  const problems = [
    bytes > BUDGET.bytes && `size ${bytes} > ${BUDGET.bytes}`,
    triangles > BUDGET.triangles && `triangles ${triangles} > ${BUDGET.triangles}`,
    drawCalls > BUDGET.drawCalls && `draw calls ${drawCalls} > ${BUDGET.drawCalls}`,
    missing.length > 0 && `missing anchors: ${missing.join(", ")}`,
  ].filter(Boolean);
  if (problems.length) {
    console.error("Over budget: " + problems.join("; "));
    process.exit(1);
  }
  console.log("Within budget.");
}
