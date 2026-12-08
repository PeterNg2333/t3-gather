# T3 Gather — Technical README

[Back to README (English)](README.md) | [繁體中文 README](README.zh-TW.md)

Microkernel virtual office and social mini-game platform built with **React 19**, **TypeScript**, **Phaser 4**, **Vite**, and **Firebase** (Auth, Cloud Firestore, Realtime Database, and Hosting).

## Documentation

- [Architecture & Platform Assumptions](docs/ARCHITECTURE.md) — Microkernel layers, plugin contracts, Firebase schema, quota budgets, and repository map
- [Game systems](docs/game-systems.md) — Controls, avatars/assets, Personal Base, Farm mechanics, and update history
- [Custom artwork and actions](docs/custom-artwork-and-actions.md) — Avatar/scene uploads, SVG sanitization, and interactive objects
- [Link to T3](docs/t3-link.md) — Local T3 activity helper and `@T3` / `@agent` composer integration
- [CI and production deployment](docs/ci-cd.md) — GitHub Actions verification, keyless OIDC deployment, optional AI PR review, and branch protection
- [Firebase rules and allowlist](apps/firestore/README.md) — Exact-email/domain admission and rule compilation
- [Contributing & Safe Workflow](CONTRIBUTING.md) — Contributor tiers, local emulator workflow, and PR process
- [Non-Technical Contributor Guide](docs/non-tech-guide.md) — Plain-English platform limits and copy-paste AI Prompt Helpers
- [Agent Rules](AGENTS.md) & [Agent Skills](.agents/skills/) — Always-on rules and on-demand skills (`gather-pr-gate`, `gather-dev-cheatsheet`, `asd-ste100`)

## Workspace Packages

- Frontend app: [`apps/client/`](apps/client/)
- Firebase rules, indexes & emulator tooling: [`apps/firestore/`](apps/firestore/)
- Optional local T3 activity & Q&A helper: [`apps/t3-link/`](apps/t3-link/)
- Protected safety, PR verification & AI review checks: [`scripts/checks/`](scripts/checks/)
- Personal local notes & scratch scripts (gitignored, never committed): `.docs/` and `.scripts/`

> Historical prototypes and proof-of-concept experiments are archived on the `backup/poc` branch and are not part of `main`.

## Local Development with Emulators

Requires **Node >= 22.16.0** and **Java 21+** (for Firestore and Realtime Database emulators).

1. Install dependencies (automatically enables `.githooks/pre-push`):

   ```powershell
   corepack pnpm install --frozen-lockfile
   ```

2. Start the local Auth (`9099`), Firestore (`8080`), RTDB (`9000`), and Emulator UI (`4000`) suite:

   ```powershell
   corepack pnpm emulators
   ```

   Emulator mode compiles rules from `apps/firestore/*.tmpl*` with tracked `allowlist.example.json` into gitignored `apps/firestore/.generated/`. Local development never requires production Firebase credentials.

3. In a second terminal, start the client dev server:

   ```powershell
   corepack pnpm dev
   ```

   In dev mode (`vite`), the client targets local emulators under project `demo-t3-gather`. Set `VITE_FIREBASE_EMULATORS=false` in `apps/client/.env.local` only when intentionally connecting to a real Firebase project.

## Verification & Pre-PR Checks

Stop manually running emulators before running the full suite (which starts and stops isolated emulator instances automatically):

```powershell
# Full pre-PR verification (safety scan, script tests, typecheck, lint, format, unit, emulator, E2E, build)
corepack pnpm verify:pr

# Fast inner-loop check (skips emulator & Playwright E2E)
corepack pnpm verify:pr:fast
```

Individual commands:

```powershell
corepack pnpm check:safety
corepack pnpm test:scripts
corepack pnpm check
corepack pnpm lint
corepack pnpm format:check
corepack pnpm test
corepack pnpm test:emulator
corepack pnpm test:e2e
corepack pnpm build
corepack pnpm start
```

## Cloud Verification

After a `main` production deployment, save each real Google account once in Chrome and run the cloud smoke suite:

```powershell
corepack pnpm e2e:cloud:login personal
corepack pnpm e2e:cloud:login work
corepack pnpm test:e2e:cloud
```

Browser login state stays in gitignored `.state/cloud/`. Set `E2E_RELEASE_SHA` to require `/version.json` to match the expected full commit SHA.

## Deployment

Every branch push and Pull Request runs CI verification in [deploy.yml](.github/workflows/deploy.yml) with emulator fixtures only. Only successful runs on `main` deploy Firebase Hosting, Firestore Rules/Indexes, and RTDB Rules via the `production` environment.

For an authorized local deployment with production policy and `apps/client/.env.local` configured:

```powershell
corepack pnpm rules:build
corepack pnpm build
corepack pnpm --filter @t3-gather/firestore exec firebase deploy --only firestore,database,hosting --project t3-gather-daddc576
```
