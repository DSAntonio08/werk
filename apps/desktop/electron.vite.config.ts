import react from "@vitejs/plugin-react";
import { defineConfig } from "electron-vite";

// Workspace packages ship TypeScript source, so they must be bundled rather than required at runtime.
const bundled = ["@roku/core", "@roku/protocol", "@roku/sandbox"];

export default defineConfig({
  main: {
    build: { externalizeDeps: { exclude: bundled } },
  },
  preload: {
    build: { externalizeDeps: { exclude: bundled } },
  },
  renderer: {
    plugins: [react()],
  },
});
