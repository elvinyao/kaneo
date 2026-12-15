import { resolve } from "node:path";

// The web app and API that integration.sh starts; see dev/README.md.
export const WEB = process.env.KANEO_ORIGIN ?? "http://localhost:5174";
export const API = `${process.env.KANEO_API ?? "http://localhost:1337/api"}/`;

// Demo accounts from dev/seed_demo.mjs, one per workspace role.
export const ACCOUNTS = {
  viewer: { email: "tanaka@example.com", name: "田中 次郎" },
  member: { email: "sato@example.com", name: "佐藤 花子" },
  owner: { email: "yamada@example.com", name: "山田 太郎" },
} as const;
export type Role = keyof typeof ACCOUNTS;

// The browser clock is fixed so "today", late bars and paging never depend on
// the day the suite runs: Tuesday 2026-12-15, noon in Tokyo.
export const NOW = new Date("2026-12-15T03:00:00Z");

export const CACHE = resolve(
  import.meta.dirname,
  "../../../.cache/sprint-gantt-e2e",
);
export const authFile = (role: Role): string =>
  resolve(CACHE, "auth", `${role}.json`);
