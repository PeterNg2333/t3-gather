# Mandatory Agent Workflow

Read only what your task needs:

1. **Before editing code:** Read `.agents/skills/gather-dev-cheatsheet/SKILL.md` (and its matching reference).
2. **Before editing docs:** Read `.agents/skills/asd-ste100/SKILL.md`.
3. **Before committing, pushing, or opening a PR:** Read `.agents/skills/gather-pr-gate/SKILL.md`.
4. **Reference docs (read on demand):**
   - Architecture, platform assumptions, and full file map: `docs/ARCHITECTURE.md`
   - Contributor tiers, protected paths, and PR process: `CONTRIBUTING.md`
   - Non-technical guide and Prompt Helpers: `docs/non-tech-guide.md`

# Always-On Core Rules

- **TypeScript-first & strict typing:** Write all new code and scripts in strict TypeScript (`.ts` / `.tsx`). Do not add `.js` / `.mjs` files except tool configs that require them. Never use `any`; use explicit types, `unknown` with narrowing, or `zod/mini`.
- **English & workspace hygiene:** Keep all committed code, UI text, and docs in English. Commit only evergreen global docs to `docs/` (ASD-STE100). Put personal notes in gitignored `.docs/` and personal scratch scripts in gitignored `.scripts/`.
- **Never push directly to `main`:** `main` auto-deploys to production Firebase. Always work on a feature branch and open a Pull Request.
- **Respect Tier 1 vs. Tier 3 boundaries:** Keep scoped contributor edits in Tier 1 (`apps/client/src/plugins/{skins,games}/**`, plugin/UI tests, `docs/**`). If a task requires editing Tier 3 protected files (`apps/firestore/**`, `.github/**`, `.agents/**`, `.githooks/**`, `scripts/checks/**`, `kernel/`, `engine/`, `ui/`, `t3-link/`, manifests, configs), **stop and escalate to a technical maintainer**.
- **File naming and layout are enforced by code:** `corepack pnpm check:safety` and `corepack pnpm lint` enforce `apps/client/src/` naming, `checkignore.json`, and `dependency-cruiser` import rules.

# Mandatory Pre-PR Gates

Complete all four gates before pushing or marking a PR ready for review (see `.agents/skills/gather-pr-gate/SKILL.md` for details):

1. **Fixed automated suite:** Stop manual emulators, then run `corepack pnpm verify:pr` (`verify:pr:fast` for fast local iteration). Never add `.skip`, `.only`, `.fixme`, `@ts-ignore`, `@ts-nocheck`, `@ts-expect-error`, or unapproved `eslint-disable`.
2. **Dangerous behaviors & code boundaries:** Verify zero XSS/eval/secret leaks, zero Spark quota or security rule regressions, full compatibility with older live production saves, and zero runtime boundary workarounds (no `window.*` globals or duplicated kernel state).
3. **Edge cases:** Add tests covering zero/negative/max bounds, empty or legacy saves, concurrency/retries/reloads, listener cleanup, compact viewports, and rejected permissions.
4. **Plain-language requirement vs. implementation gap check:** For non-technical teammates, clarify expectations in plain language before coding, report what works vs. any gap or simplification in plain language before opening a PR, prove every verified item with concrete test or emulator evidence, and fill out `.github/PULL_REQUEST_TEMPLATE.md`.
