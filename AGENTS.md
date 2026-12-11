# Mandatory Agent Workflow

Read only what your task needs:

1. **Before editing code:** Read `.agents/skills/gather-dev-cheatsheet/SKILL.md` (and its matching reference).
2. **Before editing docs:** Read `.agents/skills/asd-ste100/SKILL.md`.
3. **Before committing, pushing, or opening a PR:** Read `.agents/skills/gather-pr-gate/SKILL.md` and `.agents/skills/mc-verify-gather/SKILL.md`.
4. **Reference docs (read on demand):**
   - Architecture, platform assumptions, and full file map: `docs/ARCHITECTURE.md`
   - Contributor tiers, protected paths, and PR process: `CONTRIBUTING.md`
   - Non-technical guide and Prompt Helpers: `docs/non-tech-guide.md`
   - Staging branch preview and private snapshots: `docs/staging-and-snapshots.md`
   - Sync tiers, game archetypes, and detection versus viewer rules: `docs/sync-architecture.md`

# Always-On Core Rules

- **TypeScript-first & strict typing:** Write all new code and scripts in strict TypeScript (`.ts` / `.tsx`). Do not add `.js` / `.mjs` files except tool configs that require them. Never use `any`; use explicit types, `unknown` with narrowing, or `zod/mini`.
- **English & workspace hygiene:** Keep all committed code, UI text, and docs in English. Commit only evergreen global docs to `docs/` (ASD-STE100). Put personal notes in gitignored `.docs/` and personal scratch scripts in gitignored `.scripts/`.
- **Open feature Pull Requests against `main`:** Never push directly to `main` or `dev`. Create feature branches from `main`. Each app PR runs full verification before merge. Successful main releases deploy to production, then update the separate dev environment when configured. For dev testing, keep the main PR in Draft and request the `preview` label. Test the latest preview before marking it ready. The legacy `dev` branch is not a release prerequisite. Preserve its unpublished work until its main PR passes review and verification.
- **Respect Tier 1 vs. Tier 3 boundaries:** Keep scoped contributor edits in Tier 1 (`apps/client/src/plugins/{skins,games}/**`, plugin/UI tests, `apps/client/e2e/verification/**`, `docs/**`). If a task requires editing Tier 3 protected files (`apps/firestore/**`, `.github/**`, `.agents/**`, `.githooks/**`, `scripts/checks/**`, `kernel/`, `engine/`, `ui/`, `t3-link/`, manifests, configs), **stop and escalate to a technical maintainer**.
- **File naming, layout, and code smells are enforced by code:** `pnpm check:safety`, `pnpm check:smells`, `pnpm check:verification`, and `pnpm lint` enforce `apps/client/src/` naming, `checkignore.json`, `dependency-cruiser` import rules, extracted constants (`constants.ts` / `*.catalog.ts`), readable function complexity, and Tier 1 verification contracts.

# Mandatory Pre-PR Gates

Complete all four gates before pushing or marking a PR ready for review (see `.agents/skills/gather-pr-gate/SKILL.md` for details):

1. **Fixed automated suite & real-surface proof:** Stop manual emulators, run `pnpm verify:feature <slug>` for affected Tier 1 features (or `--allow-draft-ci` for a Draft PR if Java is unavailable locally), then run `pnpm verify:pr` (`verify:pr:fast` for fast local iteration). Never add `.skip`, `.only`, `.fixme`, `@ts-ignore`, `@ts-nocheck`, `@ts-expect-error`, or unapproved `eslint-disable`.
2. **Dangerous behaviors & code boundaries:** Verify zero XSS/eval/secret leaks, zero Spark quota or security rule regressions, full compatibility with older live production saves, and zero runtime boundary workarounds (no `window.*` globals or duplicated kernel state).
3. **Edge cases:** Add tests covering zero/negative/max bounds, empty or legacy saves, concurrency/retries/reloads, listener cleanup, compact viewports, and rejected permissions.
4. **Plain-language requirement vs. implementation gap check:** For non-technical teammates, clarify expectations in plain language before coding, report what works vs. any gap or simplification in plain language before opening a PR, prove every verified item with concrete test or emulator evidence, and fill out `.github/PULL_REQUEST_TEMPLATE.md`.
