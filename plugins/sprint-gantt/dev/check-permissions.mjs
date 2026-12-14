// Calls every Sprint gantt route as viewer, member and owner, and prints the
// status codes next to the expected ones. Uses the seeded demo accounts.
// Usage: see README.md. Writes only harmless data (an empty Sprint it removes
// again, the same row order, the same holiday list).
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

const owner = await signIn("yamada@example.com");
const member = await signIn("sato@example.com");
const viewer = await signIn("tanaka@example.com");

const workspaces = (await call(owner, "GET", "/workspace")).data;
const workspaceId = (
  Array.isArray(workspaces) ? workspaces : workspaces.workspaces
)[0].id;
const projects = (
  await call(owner, "GET", `/project?workspaceId=${workspaceId}`)
).data;
const projectId = (Array.isArray(projects) ? projects : projects.projects)[0]
  .id;
const plugin = `/plugins/sprint-gantt`;
const project = `${plugin}/projects/${projectId}`;
const plan = (await call(owner, "GET", `${project}/plan`)).data;
const tasks = (await call(owner, "GET", `/task/tasks/${projectId}`)).data;
const firstTask = tasks.data?.columns?.flatMap((c) => c.tasks ?? [])[0]?.id;
if (!firstTask) throw new Error("no task found in the project");
const holidays = (
  await call(owner, "GET", `${plugin}/workspaces/${workspaceId}/holidays`)
).data;
const sprintBody = {
  name: "permission check",
  start: "2027-03-01",
  end: "2027-03-31",
};

const rows = [];
async function expect(label, who, cookie, method, path, body, want) {
  const r = await call(cookie, method, path, body);
  rows.push({ label, who, want, got: r.status, ok: r.status === want });
  return r;
}

await expect(
  "read plan",
  "anonymous",
  null,
  "GET",
  `${project}/plan`,
  undefined,
  401,
);
await expect(
  "read plan",
  "viewer",
  viewer,
  "GET",
  `${project}/plan`,
  undefined,
  200,
);
await expect(
  "create Sprint",
  "viewer",
  viewer,
  "POST",
  `${project}/sprints`,
  sprintBody,
  403,
);
await expect(
  "set membership",
  "viewer",
  viewer,
  "PUT",
  `${project}/membership/${firstTask}`,
  { sprintId: null },
  403,
);
await expect(
  "set row order",
  "viewer",
  viewer,
  "PUT",
  `${project}/order`,
  { order: plan.order },
  403,
);
await expect(
  "read holidays",
  "viewer",
  viewer,
  "GET",
  `${plugin}/workspaces/${workspaceId}/holidays`,
  undefined,
  200,
);
await expect(
  "save holidays",
  "viewer",
  viewer,
  "PUT",
  `${plugin}/workspaces/${workspaceId}/holidays`,
  holidays,
  403,
);
const created = await expect(
  "create Sprint",
  "member",
  member,
  "POST",
  `${project}/sprints`,
  sprintBody,
  201,
);
if (created.data?.id) {
  await expect(
    "delete Sprint",
    "member",
    member,
    "DELETE",
    `${project}/sprints/${created.data.id}`,
    undefined,
    204,
  );
}
await expect(
  "set row order",
  "member",
  member,
  "PUT",
  `${project}/order`,
  { order: plan.order },
  200,
);
await expect(
  "save holidays",
  "member",
  member,
  "PUT",
  `${plugin}/workspaces/${workspaceId}/holidays`,
  holidays,
  403,
);
await expect(
  "save holidays",
  "owner",
  owner,
  "PUT",
  `${plugin}/workspaces/${workspaceId}/holidays`,
  holidays,
  200,
);
await expect(
  "change task dates (Kaneo)",
  "viewer",
  viewer,
  "PATCH",
  `/task/${firstTask}`,
  { startDate: "2027-01-01T00:00:00.000Z" },
  403,
);
await expect(
  "other project id",
  "member",
  member,
  "GET",
  `${plugin}/projects/not-a-project/plan`,
  undefined,
  404,
);

console.table(rows);
process.exitCode = rows.every((r) => r.ok) ? 0 : 1;
