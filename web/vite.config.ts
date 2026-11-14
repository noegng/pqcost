import { defineConfig } from "vitest/config";

export default defineConfig({
  // Relative asset paths: the build works from any static host or sub-path.
  base: "./",
  build: { target: "es2022", sourcemap: true },
  // Presets are the core's reference scenarios, read from the crate.
  server: { fs: { allow: [".."] } },
  test: { environment: "node", include: ["src/**/*.test.ts"] },
});
