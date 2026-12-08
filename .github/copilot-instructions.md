# GitHub Copilot Code Review Instructions

Static checks (`corepack pnpm verify:pr` in `.github/workflows/deploy.yml`) already verify TypeScript, ESLint, `dependency-cruiser`, Prettier, `checkignore.json` layout, file naming, unit tests, Firebase security rules, and Playwright E2E.

Focus Pull Request reviews on high-signal semantic issues that static tools miss:

## 1. Code Boundary Protection

- Flag runtime workarounds that bypass `dependency-cruiser` or plugin isolation:
  - Sharing plugin state via `window.*` globals, global DOM queries across plugins, or monkey-patching shared objects.
  - Duplicating `kernel/` or `firebase/` logic inside `plugins/`.
  - Weakening `.dependency-cruiser.cjs`, `checkignore.json`, `eslint.config.js`, or `scripts/checks/safety-check.mjs`.
- Flag any Tier 3 protected path change (`.agents/**`, `.githooks/**`, `.github/**`, `apps/firestore/**`, `apps/t3-link/**`, `apps/client/src/{kernel,engine,ui,main.tsx}`, `scripts/checks/**`, package manifests, `firebase.json`, `AGENTS.md`, `CLAUDE.md`) that lacks clear maintainer justification.

## 2. Original Requirement vs. Implementation Gap

- Check the PR description's **Original Requirements vs. Implementation Gaps (Plain Language)** table against the actual diff and tests.
- Flag claims marked `Built` when the diff only stubs the behavior, skips key edge cases, or lacks executable test evidence.
- Flag silent simplifications or missing features that are not disclosed honestly in plain language.

## 3. TypeScript-First & Strict Typing

- Flag any new `.js` / `.mjs` / `.cjs` files (except tool configs that require them).
- Flag any `any` usage, unsafe type assertions (`as unknown as ...`), or type-safety bypasses (`@ts-ignore`, `@ts-nocheck`, `@ts-expect-error`, `eslint-disable`).

## 4. Dangerous Behaviors, Spark Quotas & Live-Save Compatibility

- **Live player saves:** Real teammates have live production documents in `members/*`, `assetLibraries/*`, `gameRooms/*`, and `sceneObjects/*`. Flag any schema change that breaks or fails to default missing fields on older saves.
- **Deterministic reducers:** Inside `GameRoom` reducers (`room.transact`), flag `Date.now()` or `Math.random()`. Reducers must be pure and use `turn.now`.
- **Spark free-tier limits:** Flag high-frequency RTDB/Firestore writes or polling, regressions to `/pos/{uid}` 5 Hz throttling or hidden/in-game pause, Firestore documents growing toward 1 MiB (`qq-farm__team-farm`), or uploads bypassing the 8-slot / 32,768-char `assetLibraries/{uid}` quota.
- **Security:** Flag XSS/raw HTML injection (`dangerouslySetInnerHTML`, `innerHTML`, unsanitized SVG), leaked secrets/emails, weakened Firestore/RTDB rules, or unauthorized external network calls.

## 5. Edge Cases & Viewport Layout

- Check whether tests cover zero/negative/max bounds (999 stock, 8 asset slots, 24 base items, 50 Farm players, 1,200 daily T3 vouchers, 10–500 arena HP), double-clicks/retries/reloads, listener cleanup on unmount/sign-out, and rejected permissions.
- For UI changes, verify centered 16:9 containment, Preview mode (`?display=preview`) bottom border clearance, compact viewports (`390x320`, `640x480`, `900x500`), dialog scrolling/focus, and IME composition safety.

## 6. Documentation Hygiene (ASD-STE100)

- Committed docs under `docs/` must be evergreen global architecture/guides in clear English (short active sentences, ASD-STE100).
- Flag personal notes, session diaries, or temporary plans committed to `docs/` (those belong in gitignored `.docs/`).
