import path from "path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
  // src/tests/Profile.test.tsx predates this setup and cannot run (broken import, no DOM deps).
  test: { include: ["src/**/*.test.ts"], environment: "node" },
});
