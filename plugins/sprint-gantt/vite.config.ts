import { defineConfig } from "vite-plus";

const buildDependencies = {
  task: "build",
  from: ["dependencies", "devDependencies"],
} as const;

export default defineConfig({
  test: {
    include: ["src/**/*.test.{ts,tsx}"],
    coverage: {
      provider: "v8",
      include: ["src/**"],
      // Type-only modules, styles and the fake Kaneo host used by the tests.
      exclude: [
        "src/**/*.test.{ts,tsx}",
        "src/**/*.d.ts",
        "src/**/*.css",
        "src/server/context.ts",
        "src/server/fake-kaneo.ts",
        "src/server/test-*.ts",
        "src/web/test-*.{ts,tsx}",
      ],
      // Every line and branch is tested; a change that drops this fails.
      thresholds: { 100: true },
    },
  },
  run: {
    tasks: {
      compile: {
        command: "kaneo-plugin build --human",
        dependsOn: [buildDependencies],
        cache: {
          input: [
            { auto: true },
            "src/**",
            "package.json",
            "tsconfig.json",
            "vite.config.ts",
            { pattern: "pnpm-lock.yaml", base: "workspace" },
          ],
          output: ["dist/**"],
        },
      },
      "check:types": {
        command: "tsc -p tsconfig.json --noEmit",
        dependsOn: [buildDependencies],
        cache: false,
      },
      "test:run": {
        command: "vp test run",
        dependsOn: [buildDependencies],
        cache: false,
      },
    },
  },
});
