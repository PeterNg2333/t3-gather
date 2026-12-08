## Summary

- What changed and why:
- Target scope (check all that apply):
  - [ ] Tier 1 — Safe content, skin, artwork, game plugin, or documentation
  - [ ] Tier 2 — Shared helpers or core feature plugins (`lobby`, `chat`, `auto-update`, `t3-link`, `shared`)
  - [ ] Tier 3 — Protected core, security rules, CI/CD, dependencies, or tooling (**requires maintainer approval**)

## Requirements & Verification Evidence

List every requested requirement and the concrete evidence proving it works end-to-end (do not mark complete from code inspection alone):

| Requirement | Code / Asset Path | Verification Evidence (test name, command, or emulator check) |
| ----------- | ----------------- | ------------------------------------------------------------- |
| 1.          |                   |                                                               |

## Mandatory Pre-PR Automated Checks

- [ ] `corepack pnpm check:safety` passed (no unsafe DOM/eval patterns, secrets, disabled tests, or layout violations)
- [ ] `corepack pnpm verify:pr` passed locally (or explain why any emulator/E2E step was deferred to CI)
- [ ] If touching Tier 1 only as a contributor: `node scripts/safety-check.mjs --base origin/main --strict-contributor` passed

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
