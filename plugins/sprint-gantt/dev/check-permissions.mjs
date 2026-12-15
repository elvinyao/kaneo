// Calls every Sprint gantt route as anonymous, viewer, member and owner and
// prints the result next to the expected one. Uses the seeded demo accounts.
// Usage: see README.md.
//
// Write routes get an empty body, so nothing is ever saved: a refused call
// answers 401 or 403 from the guard, and an allowed one gets past the guard
// and stops at validation with 400.
const BASE = process.env.KANEO_API ?? "http://localhost:1337/api";
const ORIGIN = process.env.KANEO_ORIGIN ?? "http://localhost:5174";
const PASSWORD = process.env.SEED_PASSWORD;
if (!PASSWORD) throw new Error("SEED_PASSWORD missing");

async function call(cookie, method, path, body) {
  const r = await fetch(BASE + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      Origin: ORIGIN,
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await r.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {}
  return {
    status: r.status,
    data,
    setCookie: r.headers.getSetCookie?.() ?? [],
  };
}

async function signIn(email) {
  const r = await call(null, "POST", "/auth/sign-in/email", {
    email,
    password: PASSWORD,
  });
  if (r.status !== 200) throw new Error(`sign-in ${email} -> ${r.status}`);
  return r.setCookie.map((c) => c.split(";")[0]).join("; ");
}

const people = {
  anonymous: null,
  viewer: await signIn("tanaka@example.com"),
  member: await signIn("sato@example.com"),
  owner: await signIn("yamada@example.com"),
};

const workspaces = (await call(people.owner, "GET", "/workspace")).data;
const workspaceId = (
  Array.isArray(workspaces) ? workspaces : workspaces.workspaces
)[0].id;
const projects = (
  await call(people.owner, "GET", `/project?workspaceId=${workspaceId}`)
).data;
const projectId = (Array.isArray(projects) ? projects : projects.projects)[0]
  .id;
const tasks = (await call(people.owner, "GET", `/task/tasks/${projectId}`))
  .data;
const firstTask = tasks.data?.columns?.flatMap((c) => c.tasks ?? [])[0]?.id;
if (!firstTask) throw new Error("no task found in the project");

const plugin = "/plugins/sprint-gantt";
const project = `${plugin}/projects/${projectId}`;
const holidays = `${plugin}/workspaces/${workspaceId}/holidays`;
const colors = `${plugin}/workspaces/${workspaceId}/colors`;

// Who may call each route: "read" (any member), "edit" (task update
// permission) or "admin" (workspace owner or admin).
const routes = [
  ["read plan", "GET", `${project}/plan`, "read"],
  ["read history days", "GET", `${project}/history`, "read"],
  ["read versions", "GET", `${project}/versions`, "read"],
  ["read holidays", "GET", holidays, "read"],
  ["read personal colours", "GET", colors, "read"],
  ["set own colour", "PUT", `${colors}/me`, "read"],
  ["log task dates", "POST", `${project}/history`, "edit"],
  ["save daily snapshot", "PUT", `${project}/versions/daily`, "edit"],
  ["create Sprint", "POST", `${project}/sprints`, "admin"],
  ["change Sprint", "PUT", `${project}/sprints/none`, "admin"],
  ["delete Sprint", "DELETE", `${project}/sprints/none`, "admin"],
  ["place tasks in Sprints and rows", "PUT", `${project}/arrangement`, "admin"],
  ["save named version", "POST", `${project}/versions`, "admin"],
  ["set status colours", "PUT", `${project}/status-groups`, "admin"],
  ["set work colours", "PUT", `${project}/work-colors`, "admin"],
  ["restore whole version", "POST", `${project}/plan/restore`, "admin"],
  ["set someone's colour", "PUT", `${colors}/someone`, "admin"],
  ["upload statutory holidays", "PUT", `${holidays}/statutory`, "admin"],
  ["upload company holidays", "PUT", `${holidays}/company`, "admin"],
  [
    "public holidays from Google",
    "POST",
    `${holidays}/statutory/sync`,
    "admin",
  ],
];
const allowed = {
  anonymous: [],
  viewer: ["read"],
  member: ["read", "edit"],
  owner: ["read", "edit", "admin"],
};

const rows = [];
for (const [who, cookie] of Object.entries(people)) {
  for (const [label, method, path, need] of routes) {
    const body = method === "GET" ? undefined : {};
    const { status } = await call(cookie, method, path, body);
    const want = allowed[who].includes(need)
      ? method === "GET"
        ? "200"
        : "past guard"
      : who === "anonymous"
        ? "401"
        : "403";
    const ok =
      want === "past guard"
        ? status !== 401 && status !== 403
        : status === Number(want);
    rows.push({ who, label, want, got: status, ok });
  }
}

const extra = [
  // Kaneo itself refuses date changes from viewers.
  [
    "change task dates (Kaneo)",
    "viewer",
    "PATCH",
    `/task/${firstTask}`,
    { startDate: "2027-01-01T00:00:00.000Z" },
    403,
  ],
  [
    "other project id",
    "member",
    "GET",
    `${plugin}/projects/not-a-project/plan`,
    undefined,
    404,
  ],
];
for (const [label, who, method, path, body, want] of extra) {
  const { status } = await call(people[who], method, path, body);
  rows.push({
    who,
    label,
    want: String(want),
    got: status,
    ok: status === want,
  });
}

console.table(rows);
const failed = rows.filter((r) => !r.ok).length;
console.log(`${rows.length - failed}/${rows.length} as expected`);
process.exitCode = failed === 0 ? 0 : 1;
