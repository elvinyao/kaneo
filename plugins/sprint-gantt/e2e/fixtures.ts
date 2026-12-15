import { test as base, type BrowserContext } from "@playwright/test";
import { authFile, type Role } from "./env.js";
import { Gantt } from "./gantt.js";
import { Kaneo, type Project } from "./kaneo.js";

type Fixtures = {
  // The workspace owner's API session, for setting up and reading data.
  kaneo: Kaneo;
  // A new, empty project of this test's own.
  project: Project;
  // Opens the project's gantt in a separate browser signed in as `role`.
  open: (role: Role) => Promise<Gantt>;
};

export const test = base.extend<Fixtures>({
  // Playwright reads a fixture's dependencies from this pattern; it has none.
  // oxlint-disable-next-line no-empty-pattern
  kaneo: async ({}, provide) => {
    const kaneo = await Kaneo.as("owner");
    await provide(kaneo);
    await kaneo.dispose();
  },
  project: async ({ kaneo }, provide) => {
    await provide(await kaneo.project());
  },
  open: async ({ browser, kaneo, project }, provide, testInfo) => {
    const contexts: BrowserContext[] = [];
    const { baseURL, locale, timezoneId, viewport } = testInfo.project.use;
    await provide(async (role) => {
      const context = await browser.newContext({
        baseURL,
        locale,
        timezoneId,
        viewport,
        storageState: authFile(role),
      });
      contexts.push(context);
      return Gantt.open(await context.newPage(), kaneo, project);
    });
    for (const context of contexts) await context.close();
  },
});

export { expect } from "@playwright/test";
