---
name: mc-verify-gather
description: >-
  Project-local real-surface verification skill for T3 Gather features. Guides
  agents through creating and maintaining Tier 1 verification contracts,
  reviewing seeded GitHub Actions E2E results and screenshots, and
  distinguishing check drift from product regressions.
---

# Verify T3 Gather on the Real Application Surface

Run this skill when creating a new Tier 1 feature or modifying an existing feature under `apps/client/src/plugins/`.

GitHub Actions runs seeded checks on app PRs with affected features.
Run local E2E only when the user explicitly requests it for this task. Do not prompt for a local run.

## 1. Application Surface and Data Isolation

- **Real surface:** Vite client (`http://127.0.0.1:5174`) connected to local Firebase Emulators (`demo-t3-gather`: Auth `9099`, Firestore `8080`, RTDB `9000`).
- **Seeded snapshot (default):** `apps/firestore/seeds/prod-like.snapshot.json` (zero PII). Includes:
  - `alice@example.com` (active veteran player with crops, Personal Base, assets, chat).
  - `bob@example.com` (teammate/visitor for read-only and privacy checks).
  - `legacy@team.example.com` (legacy v1 save missing optional fields).
  - `maxed@team.example.com` (full 8/8 assets, 999 farm stock, 24 base items, 20 log items).
- **Private team snapshot (optional, local only):** Run `pnpm snapshot:pull` to save a private team snapshot into gitignored `.state/private-snapshot.json`. Pass `--private` to `pnpm emulators:seeded` or an explicitly requested `pnpm verify:feature <slug> --local-e2e`. Never commit `.state/`.
- **Manual interactive run:** Run `pnpm emulators:seeded` in Terminal 1, then run `pnpm dev` in Terminal 2.

## 2. Feature Verification Map

Every Tier 1 plugin directory must be covered by a contract file in `apps/client/e2e/verification/<feature-id>.verify.json`.

Current baseline contracts:

| Feature ID | Owner Paths | E2E Spec |
| --- | --- | --- |
| `qq-farm` | `apps/client/src/plugins/games/qq-farm/` | `apps/client/e2e/ui/farm-responsive.spec.ts` |
| `personal-base` | `apps/client/src/plugins/games/personal-base/` | `apps/client/e2e/ui/personal-base.spec.ts` |
| `office-skins` | `apps/client/src/plugins/skins/` | `apps/client/e2e/ui/lobby-responsive.spec.ts` |

## 3. Create Verification for a New Feature (`$mc-create-verification`)

1. Stop before coding and ask the contributor four short plain-language questions:
   - What happens after a page reload or when a legacy player save (`legacy@team.example.com`) opens the feature?
   - What is the maximum cap (items, coins, actions, or frequency) so users cannot exceed free-tier quotas?
   - What do other teammates (`bob@example.com`) see, and how does it fit inside a compact 16:9 viewport (`640x480` / `390x320`)?
   - What invalid or unauthorized action must be rejected safely (controlled failing case)?
2. Create `apps/client/e2e/verification/<slug>.verify.json` with `schemaVersion`, `featureId`, `ownerPaths`, `userJourney`, `guardrails`, and `verification`.
3. Create or update the Playwright spec at `apps/client/e2e/ui/<slug>.spec.ts`. Exercise the real browser UI against the seeded emulator:
   - One positive end-to-end user journey with reload persistence when applicable.
   - One controlled failing case proving the test catches invalid input, zero/max bounds, or unauthorized access.
   - One legacy or compact 16:9 viewport check.
4. Run `pnpm verify:pr` to check contracts locally. Report pending E2E results before pushing.
5. Inspect the GitHub Actions screenshots with the contributor before marking the PR ready.

## 4. Maintain Verification for Existing Features (`$mc-maintain-verification`)

When a change modifies files covered by `ownerPaths` in an existing `*.verify.json`:

1. Check the existing spec and available GitHub Actions evidence before editing assertions.
2. Classify the result:
   - **In sync:** Existing spec passes unchanged against the real surface.
   - **Check drift:** Expected product behavior intentionally changed. Update the spec, explain why in `verification.driftReason` inside `*.verify.json`, and verify the next GitHub Actions run.
   - **Product regression:** Product code broke an existing invariant. Fix the product code rather than weakening assertions.
   - **Blocked:** If evidence is missing, keep the PR in draft. Inspect the CI logs and report the gap.
3. Confirm the controlled failing case still fails when guarded invariants are violated.

## 5. Evidence and Cleanup

- In GitHub Actions, check the `feature_e2e` job and download `feature-verification-screenshots`. For reused evidence, inspect the source run.
- Locally, `pnpm verify:feature <slug>` validates the contract only. It creates no E2E proof.
- Only for an explicit local request, use `pnpm verify:feature <slug> --local-e2e`.
- Local runs write `.state/verify-proof.json` and `.state/verify-screenshots/<slug>/`. Never commit these files.
