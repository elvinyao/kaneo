import { mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { request } from "@playwright/test";
import { ACCOUNTS, API, authFile, type Role, WEB } from "./env.js";

// Signs in each role once and keeps its session for the tests.
export default async function globalSetup(): Promise<void> {
  const password = process.env.SEED_PASSWORD;
  if (!password) throw new Error("SEED_PASSWORD is not set; see dev/README.md");
  await mkdir(dirname(authFile("owner")), { recursive: true });
  for (const role of Object.keys(ACCOUNTS) as Role[]) {
    const api = await request.newContext({
      baseURL: API,
      extraHTTPHeaders: { Origin: WEB },
    });
    const response = await api.post("auth/sign-in/email", {
      data: { email: ACCOUNTS[role].email, password },
    });
    if (!response.ok()) {
      throw new Error(`Signing in as ${role} failed: ${response.status()}`);
    }
    await api.storageState({ path: authFile(role) });
    await api.dispose();
  }
}
