## Summary

- What changed and why:
- Target scope (check all that apply):
  - [ ] Tier 1 — Safe content, skin, artwork, game plugin, or documentation
  - [ ] Tier 2 — Shared helpers or core feature plugins (`lobby`, `chat`, `auto-update`, `t3-link`, `shared`)
  - [ ] Tier 3 — Protected core, security rules, CI/CD, dependencies, or tooling (**requires maintainer approval**)

## Original Requirements vs. Implementation Gaps (Plain Language)

Summarize the user's original request in plain language, what was actually built and verified, and any gap or simplification the user accepted:

| Original Requirement (Plain Language) | Status (`Built` / `Partial` / `Not Built`) | Gap or Simplification (Plain Language) | Code Path & Verification Evidence |
| ------------------------------------- | ------------------------------------------ | -------------------------------------- | --------------------------------- |
| 1.                                    |                                            |                                        |                                   |

- [ ] The contributor reviewed the plain-language gap summary above and confirmed it matches their expectation.

- [ ] This PR targets `main`.
- [ ] If dev testing is needed, this PR stayed in Draft until the latest `preview` deployment was reviewed.

## Code Boundary Check

- [ ] No forbidden cross-layer or sibling-plugin imports (`pnpm lint` / `dependency-cruiser` passed)
- [ ] No runtime boundary workarounds (no `window.*` globals to share plugin state, no duplicated kernel/Firebase logic, no weakened `checkignore.json` or `.dependency-cruiser.cjs` rules)

## Local Checks and GitHub Actions Results

- [ ] `pnpm check:safety`, `pnpm check:smells`, and `pnpm check:verification` passed (no unsafe DOM/eval patterns, secrets, disabled tests, code smells, or missing verification contracts)
- [ ] `pnpm verify:pr` passed locally without emulator or browser tests.
- [ ] GitHub Actions `verify` passed for the latest PR commit. Link the run and list any pending checks.
- [ ] For affected features, review the seeded E2E results and screenshots from GitHub Actions before marking this PR ready.
- [ ] If touching Tier 1 only as a contributor: `node scripts/checks/safety-check.mjs --base origin/main --strict-contributor` passed
- [ ] Verified all non-negotiable invariants in `.agents/skills/gather-pr-gate/SKILL.md` and `.agents/skills/mc-verify-gather/SKILL.md`
- [ ] Any new or updated documentation is in English and follows `.agents/skills/asd-ste100/SKILL.md` (personal scratch notes stay in `.docs/`, never committed)

## Edge Cases & Boundary Checks

List the specific boundary conditions tested (for example: zero/negative/max quotas, legacy player saves missing new fields, concurrent actions/reload, compact viewports `390x320` / `640x480`, Preview mode, unauthorized visitor/non-allowlisted rejection):

- [ ] Numeric / quota boundaries checked:
- [ ] Empty / legacy saved state compatibility checked:
- [ ] Concurrency, retry, reload, and cleanup lifecycle checked:
- [ ] Layout / viewport / input focus & IME boundaries checked:

## Dangerous Behavior Self-Audit

- [ ] No hardcoded secrets, API keys, private keys, real emails, `.env.local`, `allowlist.local.json`, or `.generated/` files
- [ ] No `dangerouslySetInnerHTML`, `innerHTML`, `eval`, `new Function`, or unsanitized SVG/URL injection
- [ ] No ESLint, TypeScript, `dependency-cruiser`, Firestore rule, or test assertions weakened, skipped (`.skip`/`.only`), or suppressed
- [ ] No unbounded Firestore/RTDB writes/listeners or regressions to Spark free-tier bandwidth/doc-size limits
- [ ] Backwards compatible with existing production player saves (no destructive schema changes)
- [ ] If any Tier 3 protected file was modified, explicit justification is written below:
