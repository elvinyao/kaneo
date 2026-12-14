// Writes the gitignored env files for the local plugin trial, with fresh
// secrets, without printing them. Existing files are left alone.
//   node plugins/sprint-gantt/dev/setup-env.mjs   (from the repository root)
import { randomBytes } from "node:crypto";
import { existsSync, writeFileSync } from "node:fs";

const secret = () => randomBytes(24).toString("base64url");
const write = (path, lines) => {
  if (existsSync(path)) return console.log(`kept ${path}`);
  writeFileSync(path, `${lines.join("\n")}\n`, { mode: 0o600 });
  console.log(`wrote ${path}`);
};

const dbPassword = secret();
write("plugins/sprint-gantt/dev/.env", [`POSTGRES_PASSWORD=${dbPassword}`]);
write(".env", [
  "# Local Sprint gantt trial (plugins/sprint-gantt/dev). Not for production.",
  `DATABASE_URL=postgresql://kaneo:${dbPassword}@host.docker.internal:5433/kaneo`,
  `AUTH_SECRET=${secret()}`,
  "KANEO_API_URL=http://localhost:1337",
  "KANEO_CLIENT_URL=http://localhost:5174",
  "KANEO_CONFIG=/workspace/plugins/sprint-gantt/dev/instance/kaneo.config.mjs",
]);
write("apps/web/.env.local", ["VITE_CLIENT_URL=http://localhost:5174"]);
