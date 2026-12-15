import { expect, type Page, test } from "@playwright/test";
import { API, WEB } from "../env.js";

// deploy/test.sh runs this with DISABLE_PASSWORD_REGISTRATION and
// DISABLE_LOGIN_FORM on, after inviting this person with the kaneo CLI.
// The account exists only in the test's Dex (deploy/test/dex.yml).
const PERSON = { email: "ito@sso.example.com", password: "dex-test-only" };

test.describe.configure({ mode: "serial" });

async function signInWithDex(page: Page): Promise<void> {
  await page.goto("/auth/sign-in");
  await page.getByRole("button", { name: "Continue with SSO" }).click();
  await page.waitForURL(/\/dex\//);
  // Each test has a new browser context, so Dex always asks.
  await page.locator('input[name="login"]').fill(PERSON.email);
  await page.locator('input[name="password"]').fill(PERSON.password);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL(
    (url) => url.origin === WEB && !/\/auth\//.test(url.pathname),
  );
}

async function session(page: Page) {
  const r = await page.request.get(`${API}auth/get-session`);
  expect(r.ok()).toBe(true);
  return (await r.json())?.user as {
    id: string;
    email: string;
    emailVerified: boolean;
  } | null;
}

let firstId = "";

test("only the identity provider signs people in", async ({ page }) => {
  await page.goto("/auth/sign-in");
  await expect(
    page.getByRole("button", { name: "Continue with SSO" }),
  ).toBeVisible();
  await expect(page.locator('input[type="password"]')).toHaveCount(0);

  const signUp = await page.request.post(`${API}auth/sign-up/email`, {
    headers: { Origin: WEB },
    data: { email: "new@example.com", password: "x".repeat(16), name: "New" },
  });
  expect(signUp.ok()).toBe(false);
});

test("a first sign-in creates the account, which accepts its invitation", async ({
  page,
}) => {
  await signInWithDex(page);
  const user = await session(page);
  expect(user).toMatchObject({ email: PERSON.email, emailVerified: true });
  firstId = user?.id ?? "";

  // The provider vouched for the email, so the invitation shows up.
  const pending = await page.request.get(`${API}invitation/pending`);
  const invitations = (await pending.json()) as { id: string }[];
  expect(invitations).toHaveLength(1);
  const accept = await page.request.post(
    `${API}auth/organization/accept-invitation`,
    {
      headers: { Origin: WEB },
      data: { invitationId: invitations[0]?.id },
    },
  );
  expect(accept.ok()).toBe(true);

  const list = await (await page.request.get(`${API}workspace`)).json();
  const workspaces = Array.isArray(list) ? list : list.workspaces;
  expect(workspaces).toHaveLength(1);
});

test("signing in again finds the same account", async ({ page }) => {
  await signInWithDex(page);
  expect((await session(page))?.id).toBe(firstId);
});
