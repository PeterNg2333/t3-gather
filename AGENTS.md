# Mandatory Agent Workflow

Read these skills before you work:

1. **Before editing code:** Read `.agents/skills/gather-dev-cheatsheet/SKILL.md` and the reference file that matches your task.
2. **Before writing or updating documentation:** Read `.agents/skills/asd-ste100/SKILL.md`.
3. **Before committing, pushing, or opening a Pull Request:** Read `.agents/skills/gather-pr-gate/SKILL.md` and run `corepack pnpm verify:pr`.

# Language and Documentation Standard

- Write all repository documentation, code identifiers, configuration labels, and default UI text in English.
- Follow the **ASD-STE100** style rules in `.agents/skills/asd-ste100/SKILL.md` for all committed docs. Keep sentences short, active, and specific.
- Commit only global architecture, system contracts, and team-wide guides to `docs/`.
- Save personal notes, WIP design plans, and one-off verification logs in gitignored `.docs/`. Never commit `.docs/`.
- Save personal or one-off utility scripts in gitignored `.scripts/`. Never commit `.scripts/`.

# Platform Assumptions

Keep every design and change aligned with these core assumptions:

1. **Team model:** ~30 trusted company teammates sign in with verified Google accounts on the compiled allowlist. Public internet users are untrusted.
2. **Serverless Spark free tier:** Production runs on Firebase Auth, Firestore, RTDB, and Hosting with zero Cloud Functions and zero Firebase Storage.
3. **Hard quota budgets:**
   - Firestore single document limit: 1 MiB (`qq-farm__team-farm` caps at 50 players, 999 stock per product, 20 activity logs).
   - RTDB monthly download budget: 10 GB (`/pos/{uid}` publishes at most 5 Hz while moving, 0 bytes idle, and pauses when hidden or in-game).
   - Shared account asset library (`assetLibraries/{uid}`): 8 slots per account, maximum 32,768 characters per rasterized PNG data URL.
   - Shared office artwork overrides (`sceneObjects`): up to 64 active overrides per skin.
   - Personal Base: 12x8 placement grid, 24 furniture items, 500 decorating coins, owner-only edits.
   - Farm T3 vouchers: 100 vouchers/hour from real observed local T3 activity, capped at 1,200 vouchers per UTC day.
4. **Live save compatibility:** Real teammates have live production documents (`members/*`, `assetLibraries/*`, `gameRooms/*`, `sceneObjects/*`). Never wipe, overwrite, or break older saves. Always default missing fields safely.
5. **Local emulator sandbox:** All local development and CI tests run against `demo-t3-gather` emulators. Contributors never need production secrets.
6. **Peer-client social combat:** Arena duels validate HP bounds (10–500) in RTDB rules but do not use an authoritative anti-cheat server.
7. **Local T3 integration:** `apps/t3-link/` runs only on `127.0.0.1:17879` and shares aggregate active status or transient Q&A replies without writing conversations to Firebase.

# Repository File Portal

Use this map to locate files quickly:

| Path                                                        | Owns                                                                                                                                                       |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `AGENTS.md`, `CLAUDE.md`                                    | Always-on rules, assumptions, file portal, and skill routing for AI agents                                                                                 |
| `.agents/skills/`                                           | On-demand agent skills (`asd-ste100`, `gather-pr-gate`, `gather-dev-cheatsheet`)                                                                           |
| `docs/`                                                     | Evergreen global documentation only (`ARCHITECTURE.md`, `game-systems.md`, `custom-artwork-and-actions.md`, `t3-link.md`, `ci-cd.md`, `non-tech-guide.md`) |
| `.docs/`, `.scripts/`                                       | Gitignored personal scratch docs and local scripts (never committed)                                                                                       |
| `CONTRIBUTING.md`, `README.md`                              | Contributor tiers, local emulator quickstart, and PR workflow                                                                                              |
| `apps/client/src/shared/`                                   | Stateless shared types, constants, helpers, `zod/mini` DTOs, and reusable dumb UI                                                                          |
| `apps/client/src/kernel/`                                   | Minimal microkernel: `EventBus`, `PluginHost`, backend `ports/`, `firebase/` adapters, public `sdk.ts`                                                     |
| `apps/client/src/engine/`                                   | Phaser 4 2D game kit, `LobbyScene`, movement/projectiles/avatars, public `kit.ts`                                                                          |
| `apps/client/src/ui/`                                       | Thin React 19 workbench, auth gate, 16:9 frame, dialogs, overlays, and toasts                                                                              |
| `apps/client/src/plugins/skins/`                            | Data-only theme skins (`default`, `dev-night`, `pokemon`) and static image assets                                                                          |
| `apps/client/src/plugins/games/`                            | Drop-in mini-games (`qq-farm`, `personal-base`)                                                                                                            |
| `apps/client/src/plugins/{lobby,chat,auto-update,t3-link}/` | Core feature plugins                                                                                                                                       |
| `apps/client/tests/`, `apps/client/e2e/`                    | Vitest unit/emulator tests and Playwright browser E2E suites                                                                                               |
| `apps/firestore/`                                           | Firestore and RTDB security rule templates, allowlist builder, and negative security tests                                                                 |
| `apps/t3-link/`                                             | Optional localhost helper for T3 activity OAuth and `@T3` / `@agent` Q&A                                                                                   |
| `scripts/checks/`                                           | Protected verification and safety scripts (`safety-check.mjs`, `verify-pr.mjs`, `ai-pr-review.mjs`, `setup-hooks.mjs`)                                     |
| `scripts/`                                                  | General project utility scripts outside `scripts/checks/`                                                                                                  |
| `.github/`, `.githooks/`                                    | CI workflows (`deploy.yml`, `pr-ai-review.yml`), `CODEOWNERS`, PR template, and `pre-push` hook                                                            |
| `checkignore.json`, `apps/client/.dependency-cruiser.cjs`   | Enforced `apps/client/src/` layout and import boundary policies                                                                                            |

# File Naming and Organization

- Use **PascalCase** only for UI components (`*.tsx`) and scene modules (`LobbyScene.ts`, `FarmScene.ts`).
- Use **kebab-case** with role suffixes (`*.dto.ts`, `*.helper.ts`, `*.service.ts`, `*.registry.ts`, `*.resolver.ts`, `*.scope.ts`, `*.host.ts`, `constants.ts`, `types.ts`) for all other files.
- Keep `apps/client/src/` production-only. Mirror unit tests under `apps/client/tests/`.
- Keep `apps/client/src/` compliant with `checkignore.json` and `apps/client/.dependency-cruiser.cjs`.

# Branching, Pull Requests, and Protected Paths

- **Never push directly to `main`.** Pushes to `main` trigger automatic production Firebase deployment. Create a feature branch from `main` and open a Pull Request using `.github/PULL_REQUEST_TEMPLATE.md`.
- **Safe contributor scope (Tier 1):** `apps/client/src/plugins/skins/**`, `apps/client/src/plugins/games/**`, `apps/client/tests/plugins/{skins,games}/**`, `apps/client/e2e/ui/**`, `docs/**`, `README.md`, `CONTRIBUTING.md`.
- **Protected scope (Tier 3 — maintainer review required via `.github/CODEOWNERS`):** `.agents/**`, `.githooks/**`, `.github/**`, `apps/firestore/**`, `apps/t3-link/**`, `apps/client/src/{kernel,engine,ui,main.tsx}`, `scripts/checks/**`, `package.json`, `pnpm-lock.yaml`, `apps/*/package.json`, `eslint.config.js`, `.dependency-cruiser.cjs`, `checkignore.json`, `firebase.json`, `AGENTS.md`, `CLAUDE.md`.
- Normal utility scripts in `scripts/` outside `scripts/checks/` are not blocked as Tier 3.
- When acting for a non-technical or Tier 1 contributor, stay inside Tier 1 and verify programmatically before pushing:

  ```powershell
  node scripts/checks/safety-check.mjs --base origin/main --strict-contributor
  ```

- If a task requires editing Tier 3 protected files, **stop and escalate to a technical maintainer** instead of bypassing architecture boundaries.

# Mandatory Pre-Commit / Pre-Push / Pre-PR Gates

Complete all four gates before pushing a branch or marking a Pull Request ready for review.

## 1. Fixed Automated Test & Verification Suite

Stop any manually running emulators before running the full suite:

```powershell
# Full pre-PR verification (required before pushing / opening a PR)
corepack pnpm verify:pr

# Fast inner-loop check (skips emulator & Playwright E2E)
corepack pnpm verify:pr:fast
```

`corepack pnpm verify:pr` runs `check:safety`, `test:scripts`, `check`, `lint`, `format:check`, `test`, `test:emulator`, `test:e2e`, and `build` in fixed order.

**Strict prohibitions:**

- Never add `.skip`, `.only`, or `.fixme` to tests.
- Never add `@ts-ignore`, `@ts-nocheck`, `@ts-expect-error`, or unapproved `eslint-disable` comments.
- Never weaken test assertions, `dependency-cruiser` rules, `checkignore.json`, or Firestore/RTDB security rules.

## 2. Dangerous-Behavior Audit

Inspect your diff for dangerous behaviors in addition to `corepack pnpm check:safety`:

- **XSS & Injection:** No `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `document.write`, `eval`, `new Function`, `javascript:` URLs, untrusted raw SVG rendering, or Node OS/FS imports in client code.
- **Secrets & Personal Files:** No hardcoded keys/tokens, real emails, `.env.local`, `allowlist.local.json`, `.generated/`, `.state/`, `.docs/`, or `.scripts/`.
- **Security & Quota Regressions:** Preserve allowlist rules, DM isolation, `revision + 1` transactions, `lastAction` checks, 8-slot asset quotas, and RTDB `/pos` throttling.
- **Live Save Compatibility:** Default missing fields safely on older production saves.
- **Unapproved Side Effects:** No unauthorized external requests, hidden telemetry, or unapproved npm dependencies.

## 3. Edge-Case & Boundary Audit

Add automated tests covering boundary conditions relevant to your change:

- **Numeric & quota caps:** Zero, negative values, `NaN`/`Infinity`, and maximum caps (999 stock, 8 asset slots, 32,768 chars, 24 base items, 50 Farm players, 1,200 daily vouchers, 10–500 arena HP).
- **Empty & legacy state:** Brand-new users, empty collections, and older saves missing new fields.
- **Concurrency & cleanup:** Double-clicks, retries, optimistic transaction conflicts, reload mid-action, deterministic `turn.now` reducers, and listener cleanup on unmount/sign-out.
- **Layout & input:** Centered 16:9 frame, compact viewports (`390x320`, `640x480`, `900x500`), Preview mode (`?display=preview`) bottom border, dialog hit targets/scrolling, focus restoration, IME composition, and Unicode.
- **Permissions & failure states:** Non-allowlisted users, visitor vs. owner edits, rejected writes, and unavailable local `t3-link`.

## 4. Code Boundary & Plain-Language Requirement Gap Verification

1. **Protect code boundaries:** Never bypass `.dependency-cruiser.cjs`, `checkignore.json`, or Tier 3 path limits through runtime hacks (such as `window.*` globals, direct DOM coupling across plugins, or duplicating kernel/Firebase state).
2. **Clarify requirements in plain language before coding:** When working with a non-technical teammate, ask short, jargon-free questions first to confirm expected user behavior (who can use it, what saves on reload, what happens at zero or max limits, and how small windows should look). Keep working notes in gitignored `.docs/`.
3. **Report original requirement vs. implementation gaps in plain language:** Before pushing or opening a PR, compare every original requirement against actual verified behavior. Tell the user in plain human language what works, what was simplified or not built, and ask them to confirm the gaps are acceptable.
4. **Prove every verified item:** Map each requirement to its concrete file path and executed verification evidence (test name + command output, or emulator browser run). Never claim verification from reading code alone or mocking away the core behavior.
5. **Complete the PR template:** Fill out every section of `.github/PULL_REQUEST_TEMPLATE.md`, including the plain-language gap table and code boundary checklist.
