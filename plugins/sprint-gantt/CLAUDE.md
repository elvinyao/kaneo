# Sprint gantt plugin

This plugin exists only in the fork `elvinyao/kaneo`, on the `sprint-gantt` branch. Kaneo's release builds cannot load it yet, so it runs on Kaneo built from this repository.

## Docs

The docs are in Chinese. Keep them that way.

- `DESIGN.md` describes the behaviour already decided. Its test counts (unit and browser) must match the suite.
- `IMPROVEMENTS.md` lists requests that are not done yet:
  - Log a new gantt request there, and write no code until the user asks for it.
  - Once an item is built and checked, describe the behaviour in `DESIGN.md`, remove the item, and leave a one-line done note.
- `dev/README.md` covers local setup, the demo data and `integration.sh`.
- `deploy/README.md`, `deploy/RUNBOOK.md` and `deploy/RUNBOOK-http.md` cover the image and the release.

UI copy lives in `src/web/translations.ts`, in en, ja and zh. Add every new key to all three.

## Behaviour that is easy to get wrong

- Weekends are always non-working days. Hiding weekends or holidays changes only the display.
- A plan arrangement has `membership`, `rows` and `lanes`. Tasks without a saved row sort after every task that has one. So when you add or reorder rows, save the rows shown now (`arrangementOf(model)`); otherwise tasks never placed by hand will jump.

## Checks

Run these through `bash .agent/run.sh` from the repository root, inside `plugins/sprint-gantt`:

- `pnpm exec vp check`: lint and format.
- `pnpm typecheck`: typecheck for the plugin.
- `pnpm --dir e2e typecheck`: typecheck for the browser tests.
- `pnpm exec vp test run --coverage.enabled`: unit tests.
  - Coverage must be 100% for statements, branches, functions and lines, or the run fails.
  - A line reached only through timing can flake in CI. Cover it with a direct test.
  - Tests run against the fake host in `src/web/test-host.tsx`. Use `host.fail("METHOD path")` to make a call fail. New tasks start as "to-do".
  - `src/web/test-gantt.tsx` has helpers to select bars, add Sprints and read the timeline.
- `dev/integration.sh`: permission checks and the Playwright browser tests, on an empty `kaneo_ci` database (see `dev/README.md`).
  - Pass means `82/82 as expected` and every browser test passing.
  - Extra arguments go to Playwright, e.g. `--config explore.config.ts`. That is a quick way to run a throwaway click-through script; delete the script afterwards.
  - Drop `kaneo_ci` when you are done.

Before calling a UI change done, click through it with Playwright on fresh demo data. Unit tests alone have missed real problems.

## Local dev stack

- PostgreSQL runs under `dev/compose.yml` on port 5433.
- The API (1337) and the web servers (5175 for the editor, 5176 for the admin) start from `.claude/launch.json`. That file and `.agent/run.sh` are local only, excluded from git.
- The demo account passwords are in `dev/demo-accounts.local.env`. Do not read that file without asking, and never print its values.

To move the local stack to a new plugin version:

1. Back up the database with `pg_dump -Fc` (through `docker compose ... exec -T postgres`).
2. Pack the plugin and reinstall it in `dev/instance`. npm will not reinstall a package with the same version, so delete `node_modules/kaneo-plugin-sprint-gantt` and `package-lock.json` first.
3. Restart the API. Its log should show `Loaded plugin kaneo-plugin-sprint-gantt <version>`.

## Commits and CI

- Write the message to `.agent/commit-msg.tmp`.
- Check it with `bash .agent/run.sh pnpm exec commitlint --edit .agent/commit-msg.tmp`.
- Commit with `HUSKY=0 git commit -F .agent/commit-msg.tmp`. The husky hooks would run project code on the host.
- commitlint reads a body line that starts with `word:` as a footer and warns.
- A push to `sprint-gantt` runs the "Sprint gantt plugin" workflow, which has two jobs: the checks, and the permission and browser tests.

## Releasing

1. Change the version in:
   - `package.json`;
   - `dev/instance/package.json` (the name of the tgz file);
   - the example versions in the three deploy docs.
2. Add an upgrade note to the upgrade section of `deploy/RUNBOOK.md`.
3. Commit as `chore(sprint-gantt): release X.Y.Z`.
4. Create the annotated tag `sprint-gantt-vX.Y.Z`.
5. Push the branch, then push the tag.

The tag starts the "Sprint gantt image" workflow. It checks that the tag matches `package.json` and tests the image. Then it publishes `ghcr.io/elvinyao/kaneo-sprint-gantt:X.Y.Z` and `:latest`, and a GitHub release with three files: the image, the deploy bundle and `SHA256SUMS`.

The `gh` token has no `read:packages` scope. To check the image, compare the digests from `docker buildx imagetools inspect` instead.
