/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  root: "client",
  plugins: [react()],
  // Live test: run `npm run server` (port 8787) and `npm run dev`; the browser calls /api on the dev origin.
  server: { proxy: { "/api": "http://127.0.0.1:8787" } },
  test: {
    root: ".",
    environment: "node",
    include: ["tests/**/*.test.{ts,tsx}"],
  },
});
