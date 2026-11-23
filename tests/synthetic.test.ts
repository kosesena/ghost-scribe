import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(__dirname, "..");
const patientsDir = path.join(root, "data/patients");

describe("synthetic data only", () => {
  it("Proves 9.12: every patient file has synthetic true", () => {
    const files = readdirSync(patientsDir).filter((f) => f.endsWith(".json"));
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) {
      const rec = JSON.parse(readFileSync(path.join(patientsDir, f), "utf8"));
      expect(rec.synthetic, f).toBe(true);
    }
  });

  it("Proves 9.13: no key-like strings or .env.local in tracked-style source files", () => {
    const skip = new Set(["node_modules", ".git", "dist"]);
    const keyLike = [/sk-[A-Za-z0-9]{20,}/, /\b[a-f0-9]{32}\b/, /ASSEMBLYAI_API_KEY\s*=\s*\S+/, /AKIA[0-9A-Z]{16}/];
    const hits: string[] = [];
    const walk = (d: string) => {
      for (const name of readdirSync(d)) {
        if (skip.has(name) || name === ".env.local" || name === "package-lock.json") continue;
        const p = path.join(d, name);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.(ts|tsx|json|md|py|html|css)$/.test(name) && !p.endsWith("tests/synthetic.test.ts")) {
          const text = readFileSync(p, "utf8");
          if (keyLike.some((re) => re.test(text))) hits.push(path.relative(root, p));
        }
      }
    };
    walk(root);
    expect(hits).toEqual([]);
  });

  it("Proves 9.13: .env.local is gitignored", () => {
    expect(readFileSync(path.join(root, ".gitignore"), "utf8")).toMatch(/\.env\.local/);
  });
});
