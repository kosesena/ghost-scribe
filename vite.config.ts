/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  root: "client",
  plugins: [react()],
  test: {
    root: ".",
    environment: "node",
    include: ["tests/**/*.test.{ts,tsx}"],
  },
});
