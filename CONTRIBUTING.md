# Contributing to T3 Gather

T3 Gather is designed so both engineers and **AI-assisted non-technical teammates** (designers, product managers, operations, game planners) can contribute features safely—provided every change stays within defined boundaries, runs against local Firebase emulators, and passes automated verification plus Pull Request review before merging into `main`.

## 1. Contributor Tiers & Path Boundaries

Every path in this repository falls into either a **Safe Contribution Zone** or a **Protected Zone**:

| Zone                                           | Paths                                                                                                                                                                                                                                                                                                                         | Who Can Change It                                                      | Notes                                                                                                                                                                                                            |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Tier 1 — Safe Content, Skins & Plugins**     | `apps/client/src/plugins/skins/**`, `apps/client/src/plugins/games/**`, `apps/client/tests/plugins/{skins,games}/**`, `apps/client/e2e/ui/**`, `docs/**`                                                                                                                                                                      | Any teammate (including AI-assisted non-technical contributors) via PR | Isolated by `dependency-cruiser` and `checkignore.json`; zero access to Firebase SDK or production secrets. New plugin folders must be declared in `checkignore.json` (maintainer reviews that 1-line addition). |
| **Tier 2 — Feature Plugins, Shared & Scripts** | `apps/client/src/plugins/{lobby,chat,auto-update,t3-link}/**`, `apps/client/src/shared/**`, `scripts/*` (outside `scripts/checks/`)                                                                                                                                                                                           | Engineers or carefully reviewed PRs                                    | Shared across multiple features; changes must preserve backwards compatibility with live player saves and layout invariants.                                                                                     |
| **Tier 3 — Protected Core, Security & CI**     | `apps/firestore/**`, `.github/**`, `.agents/**`, `.githooks/**`, `apps/client/src/{kernel,engine,ui,main.tsx}`, `apps/t3-link/**`, `scripts/checks/**`, `package.json`, `pnpm-lock.yaml`, `apps/*/package.json`, `eslint.config.js`, `.dependency-cruiser.cjs`, `checkignore.json`, `firebase.json`, `AGENTS.md`, `CLAUDE.md` | **Maintainers only** (`.github/CODEOWNERS` required review)            | Controls authentication, database rules, Spark free-tier bandwidth, OS command execution, agent rules, CI gates, and production deployment.                                                                      |

> **For non-technical contributors using an AI coding agent:**
> Read [Non-Technical Contributor Guide and Prompt Helpers](docs/non-tech-guide.md) first. Keep personal scratch docs in gitignored `.docs/` and personal scripts in gitignored `.scripts/`—commit only global architecture and team guides to `docs/` in English (ASD-STE100). If a feature requires changes to Tier 3 protected files, ask a technical maintainer first.

## 2. Safe Local Sandbox Workflow

Contributors never need production Firebase credentials, allowlists, or cloud access:

1. Create a feature branch from `dev` (never commit directly to `dev` or `main`):

   ```powershell
   git checkout dev
   git pull origin dev
   git checkout -b feat/<short-description>
   ```

2. Install Node 22.16 or later and pnpm 10 (`npm install -g pnpm`). Then run locally against the isolated Firebase emulators (`demo-t3-gather`):

   ```powershell
   pnpm install --frozen-lockfile
   pnpm emulators
   ```

   In a second terminal:

   ```powershell
   pnpm dev
   ```

3. Use emulator accounts (for example `alice@example.com` from `apps/firestore/allowlist.example.json`) to test your feature visually in the browser.

## 3. Mandatory Pre-Push & Pre-PR Verification

Before pushing a branch or marking a PR ready for review, run the fixed verification workflow (see [AGENTS.md](AGENTS.md) for the full agent checklist):

```powershell
# Fast check during iteration
pnpm verify:pr:fast

# Full verification required before opening/merging a PR (stop manual emulators first)
pnpm verify:pr
```

To enforce Tier 1 contributor path restrictions programmatically during local checks:

```powershell
node scripts/checks/safety-check.mjs --base origin/main --strict-contributor
```

Installing dependencies configures `.githooks/pre-push` so local pushes run `pnpm verify:pr:fast` automatically. GitHub Actions enforces the full `verify` gate on every Pull Request.

Never skip, disable, or weaken ESLint rules, `dependency-cruiser` rules, TypeScript checks, Firestore security rules, or tests to make a check pass.

## 4. Pull Request & Review Process

1. Push your feature branch and open a Pull Request against `dev` using [`.github/PULL_REQUEST_TEMPLATE.md`](.github/PULL_REQUEST_TEMPLATE.md).
2. Fill out every section honestly:
   - **Requirements & Verification Evidence**: Show how each requested behavior was verified (automated test or real emulator run), not just assumed from reading code.
   - **Edge Cases Checked**: List boundary values, empty/legacy save compatibility, concurrency/reload behavior, and compact viewport checks.
   - **Dangerous Behavior Self-Audit**: Confirm no secrets, no XSS/unsafe DOM/SVG patterns, no weakened checks, and no unbounded Firebase reads/writes.
3. Wait for the `verify` GitHub Actions workflow to pass and inspect the **PR Safety & Scope Summary** and feature screenshots.
4. Any contributor can review and approve Tier 1 Pull Requests into `dev`. Merging to `dev` deploys to the isolated `dev` Firebase project (`staging` environment) when configured.
5. A maintainer (`@PeterNg2333`) reviews and merges `dev` into `main` to release to production Firebase.
