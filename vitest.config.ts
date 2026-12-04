import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["supabase/functions/**/*.test.ts", "src/**/*.test.ts", "modules/**/*.test.ts"],
    environment: "node",
  },
});
