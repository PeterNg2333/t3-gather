---
name: gather-pr-gate
description: >-
  Mandatory pre-push and pre-PR verification gate for T3 Gather. Lists
  non-negotiable product invariants, their exact automated tests, dangerous
  behavior checks, boundary checks, and requirement verification format.
  Read before opening or updating any Pull Request.
---

# T3 Gather PR Gate & Non-Negotiable Invariants

Read this skill before committing, pushing, or opening a Pull Request. Every Pull Request must preserve all invariants below and pass the fixed verification suite.

## 1. Non-Negotiable Invariants (Must Never Break)

| Area                                | Invariant                                                                                                                                                                                                                                                                                     | Enforced By                                                                                                              |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| **Layer isolation**                 | `plugins/` imports only `kernel/sdk.ts`, `shared/*`, and (for games) `engine/kit.ts`. `skins/*` ships data and static assets only, with zero npm packages.                                                                                                                                    | `apps/client/.dependency-cruiser.cjs` (`pnpm lint`)                                                             |
| **Source file layout**              | Every folder and file type under `apps/client/src/` matches `checkignore.json`. Tests stay under `apps/client/tests/` and `apps/client/e2e/`.                                                                                                                                                 | `scripts/checks/safety-check.mjs` (`pnpm check:safety`)                                                         |
| **Auth & allowlist**                | Only verified Google accounts in the compiled allowlist can read or write Firebase. Unauthenticated load makes 0 DB reads.                                                                                                                                                                    | `apps/firestore/tests/security.emulator.mjs` (`pnpm test:emulator`)                                             |
| **DM privacy & chat**               | Direct messages use canonical `dm_{minUid}_{maxUid}` IDs and atomic `getAfter` batch writes. Non-participants cannot read or write DMs.                                                                                                                                                       | `apps/firestore/tests/security.emulator.mjs`, `apps/client/e2e/multiplayer/office.spec.ts`                               |
| **Asset quota & SVG safety**        | Each account has at most 8 shared asset slots, max 32,768 chars per PNG data URL. Raw SVG is never shared; scripts/styles/external refs are rejected.                                                                                                                                         | `apps/client/tests/kernel/firebase/asset-base.emulator.test.ts`, `apps/client/e2e/ui/custom-artwork.spec.ts`             |
| **RTDB free-tier throttle**         | `/pos/{uid}` publishes at most 5 Hz while moving (0 bytes idle) and pauses when hidden or in-game.                                                                                                                                                                                            | `apps/client/tests/kernel/firebase/*.emulator.test.ts`                                                                   |
| **Farm concurrency & legacy saves** | `qq-farm__team-farm` uses `revision + 1` atomic transactions, deterministic `turn.now` reducers (never `Math.random()`), basic structural Firestore rules (50-player cap, no deleting other players), 999 stock cap, 1,200 daily T3 voucher cap, and defaults missing fields for older saves. | `apps/client/tests/plugins/games/qq-farm/**`, `apps/client/e2e/ui/farm-*.spec.ts`, `pnpm test:emulator`         |
| **Personal Base ownership**         | Owners edit within 12x8 grid, 24 items, and 500-coin budget. Visitors can only view.                                                                                                                                                                                                          | `apps/client/tests/kernel/firebase/asset-base.emulator.test.ts`, `apps/client/e2e/ui/personal-base.spec.ts`              |
| **16:9 viewport & Preview mode**    | Map, chat row, and dialogs stay inside the centered 16:9 frame at desktop and compact viewports (`390x320`, `640x480`, `900x500`) and above the Preview bottom border (`?display=preview`).                                                                                                   | `apps/client/e2e/ui/lobby-responsive.spec.ts`, `display-mode.spec.ts`, `panel-dialog.spec.ts`, `farm-responsive.spec.ts` |
| **No secrets or personal files**    | Never commit `.env.local`, `allowlist.local.json`, `.generated/`, `.state/`, `.docs/`, `.scripts/`, or hardcoded API keys/tokens.                                                                                                                                                             | `scripts/checks/safety-check.mjs` (`pnpm check:safety`)                                                         |
| **Code smells & readability**       | Extract repeated inline constants to `constants.ts` or `*.catalog.ts`, keep layer boundaries clean (no `window.__*`, no deep cross-boundary `../../`), and keep functions readable (`max-depth`, `complexity`, `max-function-lines`, `long-condition`, `long-jsx-class-name`). | `scripts/checks/code-smells.mjs` (`pnpm check:smells`)                                                                   |
| **Real-surface verification**       | Every Tier 1 plugin directory has a valid `apps/client/e2e/verification/<slug>.verify.json` contract, a real Playwright spec with controlled failure coverage, and fresh proof (`pnpm verify:feature <slug>`). | `scripts/checks/verification-gate.mjs` (`pnpm check:verification`)                                                       |
| **No bypassed checks**              | Never commit `.skip`, `.only`, `.fixme`, `@ts-ignore`, `@ts-nocheck`, `@ts-expect-error`, or unapproved `eslint-disable`.                                                                                                                                                                     | `scripts/checks/safety-check.mjs`                                                                                        |

## 2. Fixed Pre-Push / Pre-PR Procedure

Stop any manually running emulators before running the full suite.

1. Run the fast inner-loop suite while iterating:

   ```powershell
   pnpm verify:pr:fast
   ```

2. Run targeted real-surface verification against the seeded emulator (see `.agents/skills/mc-verify-gather/SKILL.md`):

   ```powershell
   pnpm verify:feature <feature-slug>
   ```

   If Java is not installed locally, run `pnpm verify:feature <feature-slug> --allow-draft-ci`, open a **Draft PR**, and confirm the CI E2E run and screenshots before marking the PR ready.

3. If acting as a Tier 1 contributor, verify no Tier 3 protected file changed:

   ```powershell
   node scripts/checks/safety-check.mjs --base origin/main --strict-contributor
   ```

4. Run the full verification suite before marking a PR ready for review:

   ```powershell
   pnpm verify:pr
   ```

### Test Evidence Reuse

`scripts/checks/test-inputs.ts` lists every suite and its input files. A suite fingerprint covers these input files, the global inputs (lockfile, root manifests, workflow, evidence scripts), the commands, and the toolchain.

- **Local:** `verify:pr` records passed fast suites in `.state/test-evidence.local.json`. If the fingerprint of a suite has not changed, the next run (including the pre-push hook) prints `[reuse]` and does not run that suite again. Run `node scripts/checks/verify-pr.mjs --fast --no-reuse` to run every suite.
- **CI:** The `plan` job reuses a suite only when a successful run of the same workflow has evidence with the same fingerprint. The source run must belong to this repository. Its workflow and evidence scripts must match the current files. The `plan` job summary shows each suite as `run` or `reused`, with the fingerprint, source run, and reason.
- **Each new HEAD gets a new `verify` run.** Reuse removes only duplicate runs of identical inputs. It never copies a result from an older commit to a newer commit.
- If evidence is missing, expired, untrusted, or the API fails, the suite runs again.
- If you add an import that reads a file outside the suite root, add that path to the suite inputs. The `scripts-fast` suite fails when a cross-package import is not declared.
- Do not add `.skip`. Do not weaken assertions. Do not use `--no-verify`. Do not mark a suite as passed without a real run.

## 3. Merge Procedure

Open feature PRs against `main`. App PRs run emulator and full browser tests automatically, without a `run-full` label.
For dev testing, keep the same PR in Draft and request the `preview` label. Review the latest preview before marking it ready.
Main releases reuse matching test evidence, deploy production, and run cloud smoke before updating the configured dev baseline.
Do not create new work on the legacy `dev` branch. Preserve unpublished work until its existing main PR passes verification and review.

1. Get the PR HEAD SHA: `gh pr view <number> --json headRefOid,statusCheckRollup`.
2. Confirm that `verify` is `SUCCESS` for that exact SHA. If it is pending, failed, or missing, do not merge.
3. Merge with the verified SHA: `gh pr merge <number> --merge --match-head-commit <sha>`.
4. If GitHub rejects the merge because HEAD changed, stop. Run the required checks again on the new HEAD.
5. Never use `gh pr merge --admin`. Never change rulesets or branch protection to merge.
6. Bypass only when the user approves this specific PR and HEAD SHA. Record the approver, the reason, the PR number, and the HEAD SHA in a PR comment before the merge.

## 4. Mandatory Self-Audit Before Hand-Off

Complete all four audits and record the results in `.github/PULL_REQUEST_TEMPLATE.md`:

1. **Code boundary protection:** Confirm zero static import violations (`dependency-cruiser`), zero undeclared directories (`checkignore.json`), zero Tier 3 edits for scoped contributors (`--strict-contributor`), and zero runtime workarounds (such as `window.*` globals, DOM scraping across plugins, or duplicating kernel/Firebase state inside a plugin).
2. **Dangerous behaviors:** Confirm zero XSS/DOM injection, zero dynamic `eval`, zero secret/PII exposure, zero Firebase rule or quota regressions, and full compatibility with older live player saves.
3. **Edge cases:** Confirm tests cover zero/negative/max bounds, empty or legacy saves, double-click/retry/reload races, listener cleanup on unmount/sign-out, compact viewports, and rejected permissions.
4. **Original requirement vs. implementation gap (plain language):**
   - Before coding, ask the user short, jargon-free questions to confirm real-world expectations (save/reload behavior, limits, small screens, other players' views) and save the agreed list in gitignored `.docs/` if helpful.
   - Before opening a PR, compare every original user requirement against actual tested behavior.
   - Report back to the user in plain human language (no code jargon): what works now, what was simplified or skipped, and why.
   - Ask the user explicitly whether the remaining gaps are acceptable before opening the PR, and copy the honest gap table into `.github/PULL_REQUEST_TEMPLATE.md`.
