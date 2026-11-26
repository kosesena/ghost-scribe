/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { createReadStream, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** Serves data/demos/visit-N/visit-N.wav and .turns.json at /demos/visit-N.wav (task 10.3). Whitelisted names only. */
const DEMO_FILE_PATTERN = /^visit-\d+(\.wav|\.turns\.json)$/; // the same list as shared/demo.ts

function demoFiles(): Plugin {
  const dir = fileURLToPath(new URL("./data/demos", import.meta.url));
  return {
    name: "ghost-scribe-demo-files",
    configureServer(server) {
      server.middlewares.use("/demos", (req, res, next) => {
        const name = (req.url ?? "").replace(/^\//, "").split("?")[0] ?? "";
        const folder = /^(visit-\d+)\./.exec(name)?.[1];
        const file = folder ? path.join(dir, folder, name) : "";
        if (!DEMO_FILE_PATTERN.test(name) || !existsSync(file)) return next();
        res.setHeader("Content-Type", name.endsWith(".wav") ? "audio/wav" : "application/json");
        createReadStream(file).pipe(res);
      });
    },
  };
}

export default defineConfig({
  root: "client",
  plugins: [react(), demoFiles()],
  // Live test: run `npm run server` (port 8787) and `npm run dev`; the browser calls /api on the dev origin.
  server: {
    proxy: { "/api": "http://127.0.0.1:8787" },
    fs: { allow: [fileURLToPath(new URL(".", import.meta.url))] }, // the static demo build reads data/ above the client root
  },
  build: { outDir: "dist", emptyOutDir: true }, // client/dist, which is gitignored
  test: {
    root: ".",
    environment: "node",
    include: ["tests/**/*.test.{ts,tsx}"],
  },
});
