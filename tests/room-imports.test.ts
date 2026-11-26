// Proves: 9.10 and 9.37 (no loaders or content URLs in client/ except the villa loader and its one URL,
// three kept out of shared/ and the flat view)
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = resolve(import.meta.dirname, "..");
const SRC = /\.(ts|tsx)$/;
/** Files allowed to import "three". Everything else must stay free of it. */
const THREE_ALLOWED = new Set([
  "client/room/scene.ts", "client/room/props.ts", "client/room/panels3d.ts", "client/room/portrait.ts",
  "client/room/villa.ts", "client/room/crowdDriver.ts", "client/room/halloween.ts", "client/room/vehicles.ts", "client/room/kiroFigure.ts",
]);
/** The one file that may load a model, what it may import for that, and the one URL it may name (9.37). */
const VILLA_FILE = "client/room/villa.ts";
const VILLA_SPECS = new Set(["three", "three/examples/jsm/loaders/GLTFLoader.js", "three/examples/jsm/libs/meshopt_decoder.module.js", "./shots", "./crowd"]);
const VILLA_URL = "/models/villa.glb";

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : SRC.test(n) ? [p] : [];
  });
}
const rel = (p: string) => relative(ROOT, p).split("\\").join("/");
const stripComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");

/** Module specifiers: static, dynamic, and `import type` flagged apart. */
export function specifiers(src: string): { spec: string; dynamic: boolean; typeOnly: boolean }[] {
  const code = stripComments(src);
  const out: { spec: string; dynamic: boolean; typeOnly: boolean }[] = [];
  for (const m of code.matchAll(/\b(import|export)\s+(type\s+)?(?:[^;'"()]*?\s+from\s+)?["']([^"']+)["']/g)) {
    out.push({ spec: m[3]!, dynamic: false, typeOnly: m[2] !== undefined });
  }
  for (const m of code.matchAll(/\bimport\(\s*["']([^"']+)["']\s*\)/g)) out.push({ spec: m[1]!, dynamic: true, typeOnly: false });
  for (const m of code.matchAll(/typeof import\(\s*["']([^"']+)["']\s*\)/g)) out.push({ spec: m[1]!, dynamic: false, typeOnly: true });
  return out;
}

const isThree = (spec: string) => spec === "three" || spec.startsWith("three/");
const clientFiles = walk(join(ROOT, "client"));
const sharedFiles = walk(join(ROOT, "shared"));

describe("room import rules (Req 11.1, 11.12, 11.17)", () => {
  it("finds the source files", () => {
    expect(clientFiles.length).toBeGreaterThan(5);
    expect(sharedFiles.length).toBeGreaterThan(5);
  });

  it("client/ imports no loader and uses no loader class", () => {
    const bad: string[] = [];
    for (const f of clientFiles) {
      if (rel(f) === VILLA_FILE) continue; // checked on its own below
      const src = readFileSync(f, "utf8");
      for (const { spec } of specifiers(src)) {
        if (/loaders?\/|GLTF|DRACO|RGBE|EXR|KTX2|FBX|OBJLoader|Loader(\.js)?$|meshopt/i.test(spec)) bad.push(`${rel(f)}: ${spec}`);
      }
      if (/\b\w*(Loader|MeshoptDecoder)\b/.test(stripComments(src))) bad.push(`${rel(f)}: *Loader identifier`);
    }
    expect(bad).toEqual([]);
  });

  it("villa.ts may use GLTFLoader and MeshoptDecoder and nothing else that loads (9.37)", () => {
    const src = readFileSync(join(ROOT, VILLA_FILE), "utf8");
    const specs = specifiers(src).map((s) => s.spec);
    expect(specs).toContain("three/examples/jsm/loaders/GLTFLoader.js");
    expect(specs).toContain("three/examples/jsm/libs/meshopt_decoder.module.js");
    expect(specs.filter((s) => !VILLA_SPECS.has(s))).toEqual([]);
    const code = stripComments(src);
    const loaderClasses = new Set([...code.matchAll(/\b(\w*Loader)\b/g)].map((m) => m[1]));
    expect([...loaderClasses]).toEqual(["GLTFLoader"]);
    expect(code).not.toMatch(/DRACO|RGBE|EXR|KTX2|FBX|OBJ|TextureLoader|setDRACOLoader|setKTX2Loader|new URL\(|import\(/);
  });

  it("villa.ts names exactly one URL, /models/villa.glb, on this origin", () => {
    const code = stripComments(readFileSync(join(ROOT, VILLA_FILE), "utf8"));
    const strings = [...code.matchAll(/(["'`])([^"'`\n]*)\1/g)].map((m) => m[2]!);
    expect(strings.filter((s) => /^(https?:)?\/\//.test(s) || /\.(glb|gltf|hdr|exr|ktx2|basis|draco|fbx|obj|png|jpe?g|webp|svg)(\?|$)/i.test(s))).toEqual([VILLA_URL]);
  });

  it("client/ has no URL for scene content", () => {
    const bad: string[] = [];
    for (const f of clientFiles) {
      const code = stripComments(readFileSync(f, "utf8"));
      for (const m of code.matchAll(/(["'`])([^"'`\n]*)\1/g)) {
        const s = m[2]!;
        if (rel(f) === VILLA_FILE && s === VILLA_URL) continue; // the one allowed model URL
        if (/^(https?:)?\/\//.test(s) || /\.(glb|gltf|hdr|exr|ktx2|basis|draco|fbx|obj|png|jpe?g|webp|svg)(\?|$)/i.test(s)) {
          bad.push(`${rel(f)}: ${s}`);
        }
      }
      if (/\bnew URL\(/.test(code)) bad.push(`${rel(f)}: new URL(`);
    }
    expect(bad).toEqual([]);
  });

  it("the portrait loads no image file, URL or network resource (Req 11.22)", () => {
    const code = stripComments(readFileSync(join(ROOT, "client/room/portrait.ts"), "utf8"));
    expect(code).not.toMatch(/\bnew Image\b|\bImage\(|\bfetch\(|XMLHttpRequest|TextureLoader|ImageBitmap|\.src\s*=|createImageBitmap|import\(/);
    expect(code).toMatch(/toDataURL/);
    // The only specifier it may import is three and the figure builder in props.ts.
    expect(specifiers(readFileSync(join(ROOT, "client/room/portrait.ts"), "utf8")).map((s) => s.spec).sort()).toEqual(["./props", "three"]);
  });

  it("shared/ never imports three", () => {
    const bad = sharedFiles.filter((f) => specifiers(readFileSync(f, "utf8")).some((s) => isThree(s.spec)));
    expect(bad.map(rel)).toEqual([]);
  });

  it("only the scene files import three", () => {
    const bad = clientFiles.filter(
      (f) => !THREE_ALLOWED.has(rel(f)) && specifiers(readFileSync(f, "utf8")).some((s) => isThree(s.spec)),
    );
    expect(bad.map(rel)).toEqual([]);
  });

  it("the static import graph from App.tsx (flat view included) never reaches three", () => {
    const seen = new Set<string>();
    const stack = [join(ROOT, "client/App.tsx")];
    const reachedThree: string[] = [];
    while (stack.length) {
      const file = stack.pop()!;
      if (seen.has(file)) continue;
      seen.add(file);
      for (const { spec, dynamic, typeOnly } of specifiers(readFileSync(file, "utf8"))) {
        if (dynamic || typeOnly) continue; // dynamic import() and erased type imports load nothing
        if (isThree(spec)) reachedThree.push(`${rel(file)}: ${spec}`);
        if (!spec.startsWith(".")) continue;
        const base = resolve(dirname(file), spec);
        const next = [base, `${base}.ts`, `${base}.tsx`, join(base, "index.ts")].find((p) => {
          try {
            return statSync(p).isFile();
          } catch {
            return false;
          }
        });
        if (next && SRC.test(next)) stack.push(next);
      }
    }
    expect(reachedThree).toEqual([]);
    expect([...seen].map(rel)).toContain("client/room/FlatView.tsx");
    // The flat bundle holds no loader code and no villa file name (9.37).
    const loaderCode = [...seen].filter((f) => /GLTFLoader|MeshoptDecoder|villa\.glb|models\/villa/.test(stripComments(readFileSync(f, "utf8"))));
    expect(loaderCode.map(rel)).toEqual([]);
    expect([...seen].map(rel)).not.toContain(VILLA_FILE);
  });
});
