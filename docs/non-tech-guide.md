# Non-Technical Contributor Guide and Prompt Helpers

This guide helps designers, planners, and operations teammates build features in T3 Gather with an AI coding agent.

## 1. What You Can Build Safely

Keep your changes in **Tier 1 (Safe Contributor Scope)**:

- **Office skins and art:** `apps/client/src/plugins/skins/**`
- **Mini-games, crops, furniture, and game balance:** `apps/client/src/plugins/games/**`
- **Plugin and UI tests:** `apps/client/tests/plugins/{skins,games}/**`, `apps/client/e2e/ui/**`, and `apps/client/e2e/verification/**`
- **Global team documentation:** `docs/**`, `README.md`, and `CONTRIBUTING.md`

Do **not** ask your agent to edit **Tier 3 Protected Files** (`apps/firestore/**`, `.github/**`, `.agents/**`, `.githooks/**`, `scripts/checks/**`, `apps/client/src/{kernel,engine,ui,main.tsx}`, `apps/t3-link/**`, `package.json`, `AGENTS.md`, or `CLAUDE.md`). If your idea needs a Tier 3 change, ask an engineer first.

## 2. Where to Put Personal Notes and Scripts

- Put personal drafts, meeting notes, and experiment plans in `.docs/`. Git ignores `.docs/` automatically so it never enters a Pull Request.
- Put personal helper scripts in `.scripts/`. Git ignores `.scripts/` automatically.
- Put only global, permanent team documentation in `docs/`. Write all `docs/` files in clear English following ASD-STE100.

## 3. Platform Limits and Assumptions in Plain English

Tell your AI agent to respect these project limits:

1. **No backend server:** T3 Gather runs on Firebase Spark free tier with zero Cloud Functions and zero Firebase Storage.
2. **Local sandbox only:** When you run `pnpm emulators` and `pnpm dev`, the app uses local fake data (`demo-t3-gather`). You cannot break live teammates' data locally.
3. **Protect live player saves:** Real teammates already have saved Farm crops, coins, avatars, and Personal Base rooms in production. New features must keep older saves working.
4. **Stay inside free-tier quotas:**
   - Each player has **8 image slots** (max 32,768 characters per PNG data URL).
   - The shared Farm room stores all teammates in one 1 MiB document (capped at 50 players, 999 stock per item, 20 log items).
   - Office movement sends at most 5 updates per second while walking and stops when idle or in a game.
5. **React vs. Phaser:**
   - **React** renders menus, dialogs, chat, shops, and card/panel mini-games.
   - **Phaser** renders the 2D office map, walking avatars, projectiles, and the 2D Farm field.
6. **Screen layout:** Every screen must fit inside the centered 16:9 frame on both desktop and small windows, including Preview mode (`?display=preview`).

## 4. Standard Local Workflow

1. Create a new branch from `main` (never commit directly to `dev` or `main`):

   ```powershell
   git checkout main
   git pull --ff-only origin main
   git checkout -b feat/my-change
   ```

2. Start the seeded local emulators in Terminal 1 (loads `alice@example.com`, `bob@example.com`, `legacy@team.example.com`, and `maxed@team.example.com`):

   ```powershell
   pnpm emulators:seeded
   ```

   If your team uses a private snapshot repository, run `pnpm snapshot:pull` first, then run `pnpm emulators:seeded -- --private`. The private snapshot stays inside gitignored `.state/`.

3. Start the app in Terminal 2:

   ```powershell
   pnpm dev
   ```

4. Test your feature in the browser using both `alice@example.com` (active account) and `legacy@team.example.com` (older save).
5. Stop the emulators, then ask your AI agent to run `pnpm verify:feature <slug>` and inspect the screenshots in `.state/verify-screenshots/<slug>/`.
6. If your machine does not have Java installed, ask your agent to run `pnpm verify:feature <slug> --allow-draft-ci`, push your branch, and open a **Draft PR**. Wait for CI to run E2E and post screenshots before marking the PR ready.
7. Open your Pull Request against **`main`**. App PRs run full automated verification before merge.
8. For dev testing, keep this PR in Draft. Ask a maintainer to add the `preview` label for a 7-day staging preview.
9. Test the latest preview before marking the PR ready. After new commits, test the updated preview again.
10. Ask a maintainer to review and merge. Production releases first, then the dev baseline receives the same version when configured.

You do not need a separate dev-to-main PR. Your main PR tracks the change from testing through release.
Dev and production databases stay separate. Preview channels share staging data and rules; they do not copy production saves.

## 5. Ready-to-Copy Prompt Helpers

Copy a template below and replace the `[bracketed]` text before sending it to your AI agent.

### A. Add or Edit an Office Skin / Decoration

```text
Read AGENTS.md and .agents/skills/gather-dev-cheatsheet/SKILL.md first.
Stay strictly inside Tier 1 (apps/client/src/plugins/skins/).
Task: [Describe the skin color tokens, floor/wall art, or office furniture change].
Keep all skins data-only with zero npm packages and fallback to the default skin.
When finished, run `node scripts/checks/safety-check.mjs --base origin/main --strict-contributor` and `pnpm verify:pr:fast`.
```

### B. Add a Farm Crop, Flower, or Balance Update

```text
Read AGENTS.md and .agents/skills/gather-dev-cheatsheet/references/firestore-and-limits.md first.
Stay strictly inside Tier 1 (apps/client/src/plugins/games/qq-farm/ and its tests).
Task: [Describe the new crop/flower, unlock level, growth time, seed price, or reward].
Rules:
- Keep reducers deterministic using turn.now (never Math.random()).
- Preserve backwards compatibility for older player saves missing the new key.
- Respect existing caps (999 stock, 50 players, 1,200 daily T3 vouchers).
- Add unit tests for edge cases (zero coins, max stock, legacy save load).
Run `pnpm verify:pr:fast` and verify Tier 1 scope.
```

### C. Build a New Panel Mini-Game Plugin

```text
Read AGENTS.md and .agents/skills/gather-dev-cheatsheet/references/phaser-and-plugins.md first.
Task: Design a `layout: 'panel'` mini-game called [game-id] under apps/client/src/plugins/games/[game-id]/.
Rules:
- Import only @/kernel/sdk.ts, @/shared/*, React, zod/mini, clsx, and lucide-react.
- Use runtime.openRoom() if multiplayer state is needed, with deterministic turn.now reducers.
- Fit cleanly inside the 16:9 frame at 1440x900, 900x500, 640x480, and 390x320.
- Tell me if a 1-line checkignore.json entry is needed so a maintainer can approve it.
```

### D. Clarify Requirements First (Before Coding)

```text
Read AGENTS.md and .agents/skills/gather-dev-cheatsheet/SKILL.md first.
Here is what I want to build: [Describe your idea in plain words].
Do not write code yet.
1. Ask me 3 to 5 short, plain-language questions (no technical jargon) to clarify what should happen in normal use and edge cases (such as page reload, zero/max limits, small screens, or other players).
2. Tell me if any part needs Tier 3 protected files (like database rules or core engine changes) that require an engineer.
3. Save our agreed plain-language requirement list in gitignored .docs/requirements.md before coding.
```

### E. Pre-PR Check, Gap Report, and Pull Request Write-Up

```text
Read .agents/skills/gather-pr-gate/SKILL.md and .agents/skills/mc-verify-gather/SKILL.md now.
1. Run `node scripts/checks/safety-check.mjs --base origin/main --strict-contributor`.
2. Run `pnpm check:smells` and fix any readability, constant extraction, or boundary placement findings.
3. Run `pnpm verify:feature <slug>` (or `--allow-draft-ci` if Java is unavailable locally) and show me the screenshots.
4. Run `pnpm verify:pr:fast` (ensure manual emulators are stopped first).
5. Compare my original plain-language requirements against what actually works and passed tests.
6. Show me a plain-language Gap Report (what works, what is partial or not built, and why) and ask me to confirm before opening the PR.
7. Draft the completed Pull Request description using .github/PULL_REQUEST_TEMPLATE.md.
```
