// Signs in as the demo owner, makes an API key that lasts a day (the shortest
// Kaneo allows) and writes it and the workspace id to the file named on the
// command line, one per line, readable by the owner only. Never prints it.
import { writeFileSync } from "node:fs";

const API = process.env.KANEO_API;
const ORIGIN = process.env.KANEO_ORIGIN;
const out = process.argv[2];
if (!API || !ORIGIN || !out || !process.env.SEED_PASSWORD) {
  throw new Error("KANEO_API, KANEO_ORIGIN, SEED_PASSWORD and a file needed");
}

async function call(cookie, method, path, body) {
  const r = await fetch(API + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      Origin: ORIGIN,
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: body && JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`${method} ${path} -> ${r.status}`);
  return { data: await r.json(), cookies: r.headers.getSetCookie() };
}

const signIn = await call(null, "POST", "/auth/sign-in/email", {
  email: "yamada@example.com",
  password: process.env.SEED_PASSWORD,
});
const cookie = signIn.cookies.map((c) => c.split(";")[0]).join("; ");
const { data: key } = await call(cookie, "POST", "/auth/api-key/create", {
  name: "image test",
  expiresIn: 24 * 60 * 60,
});
const { data: list } = await call(cookie, "GET", "/workspace");
const workspaces = Array.isArray(list) ? list : list.workspaces;
writeFileSync(out, `${key.key}\n${workspaces[0].id}\n`, { mode: 0o600 });
console.log("Saved an API key for the next phase.");
