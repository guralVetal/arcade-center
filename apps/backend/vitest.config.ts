import { defineConfig } from "vitest/config";
export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
    // Integration test files share one disposable database (and truncate it) — run files one by one then.
    fileParallelism: !process.env.TEST_DATABASE_URL,
  },
});
