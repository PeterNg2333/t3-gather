# Repository Language

Use English for documentation, code identifiers and comments, configuration labels, and default UI text.

# File Naming and Organization

- Use **PascalCase** only for modules and UI components (for example, React components `*.tsx` or scene modules such as `LobbyScene.ts`).
- Use **server-like lowercase naming** (`kebab-case` with role suffixes such as `*.dto.ts`, `*.helper.ts`, `*.service.ts`, `*.registry.ts`, `*.resolver.ts`, `*.scope.ts`, `*.host.ts`, `constants.ts`, `types.ts`) for all other files.
- Keep unit tests in `apps/client/tests/` mirrored by layer/module (`tests/shared/`, `tests/kernel/`, etc.), keeping `apps/client/src/` production-only.
- Keep `apps/client/src/` compliant with `checkignore.json` and `apps/client/.dependency-cruiser.cjs`. Declare any new plugin or allowed subfolder explicitly when approved.

# Branching, Pull Requests, and Protected Paths

- **Never push directly to `main`.** Merging or pushing to `main` triggers automatic production Firebase deployment. Always create a feature branch from `main` and open a Pull Request using `.github/PULL_REQUEST_TEMPLATE.md`.
- **Safe contributor scope (Tier 1):** `apps/client/src/plugins/skins/**`, `apps/client/src/plugins/games/**`, `apps/client/tests/plugins/{skins,games}/**`, `apps/client/e2e/ui/**`, `docs/**`, `README.md`, `CONTRIBUTING.md`.
- **Protected scope (Tier 3 — maintainer review required via `.github/CODEOWNERS`):** `.github/**`, `apps/firestore/**`, `apps/t3-link/**`, `apps/client/src/{kernel,engine,ui,main.tsx}`, `scripts/**`, `package.json`, `pnpm-lock.yaml`, `apps/*/package.json`, `eslint.config.js`, `.dependency-cruiser.cjs`, `checkignore.json`, `firebase.json`, `AGENTS.md`.
- When acting for a non-technical contributor or scoped feature contributor, stay inside Tier 1 and verify path restrictions programmatically before pushing:

  ```powershell
  node scripts/safety-check.mjs --base origin/main --strict-contributor
  ```

- If a requirement cannot be implemented without modifying Tier 3 protected files (for example, new Firestore security rules, kernel APIs, or npm dependencies), **stop and escalate to a technical maintainer** instead of hacking around architecture boundaries.

# Mandatory Pre-Commit / Pre-Push / Pre-PR Rules

Every contributor and AI agent MUST complete all four gates below before pushing a branch or marking a Pull Request ready for review.

## 1. Fixed Automated Test & Verification Suite

Run the standardized verification runner from the repository root (stop any manually running emulators first so fresh emulator instances can start cleanly):

```powershell
# Full pre-PR verification (required before pushing / opening a PR)
corepack pnpm verify:pr

# Fast check during local iteration (skips emulator & Playwright E2E)
corepack pnpm verify:pr:fast
```

`corepack pnpm verify:pr` runs, in order:

1. `corepack pnpm check:safety` (dangerous-behavior scan, secret/local-file check, disabled-test check, `checkignore.json` layout check)
2. `corepack pnpm test:scripts` (safety script unit tests)
3. `corepack pnpm check` (TypeScript type checking)
4. `corepack pnpm lint` (ESLint + `dependency-cruiser` import boundary enforcement)
5. `corepack pnpm format:check` (Prettier formatting)
6. `corepack pnpm test` (all workspace unit tests)
7. `corepack pnpm test:emulator` (Firestore/RTDB negative security tests + adapter integration)
8. `corepack pnpm test:e2e` (Playwright multi-account emulator browser suite)
9. `corepack pnpm build` (production bundle build)

**Strict prohibitions:**

- Never add `.skip`, `.only`, or `.fixme` to tests to bypass failures.
- Never add `@ts-ignore`, `@ts-nocheck`, `@ts-expect-error`, or `eslint-disable` comments to silence errors.
- Never weaken assertions, `dependency-cruiser` rules, `checkignore.json`, or Firestore/RTDB security rules to make tests pass.

## 2. Dangerous-Behavior Audit

In addition to passing `corepack pnpm check:safety`, explicitly inspect the diff for dangerous behaviors:

- **XSS & Code Injection:** No `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `document.write`, `eval`, `new Function`, `javascript:` URLs, raw untrusted SVG injection, or Node OS/filesystem imports in browser code.
- **Secrets & PII:** No hardcoded API keys, tokens, private keys, real teammate email addresses, `.env.local`, `allowlist.local.json`, `.state/`, or `apps/firestore/.generated/` files.
- **Security & Quota Regressions:** Preserve verified Google allowlist checks, DM membership isolation, `revision + 1` atomic game-room transactions, `lastAction` Farm validation, 8-slot / 32,768-char asset limits, and RTDB `/pos` throttling (≤ 5 Hz while moving, paused when hidden or in-game).
- **Live Save Compatibility:** Never break, overwrite, or reset existing production player documents (`members/*`, `assetLibraries/*`, `gameRooms/*`, `sceneObjects/*`). New schema fields must default safely when reading older saves.
- **Unapproved Side Effects:** No unauthorized external network requests, hidden telemetry, or unapproved npm dependencies.

## 3. Edge-Case & Boundary Audit

Explicitly check and add automated tests (unit, emulator, or Playwright E2E) for boundary conditions relevant to your change:

- **Numeric & Quota Limits:** Zero, negative values, `NaN`/`Infinity`, and maximum caps (such as 999 stock, 8 asset slots, 32,768-char data URLs, 24 base items, 50 Farm players, 1,200 daily T3 vouchers, 10–500 arena HP).
- **Empty & Legacy State:** Brand-new users, empty lists, and legacy saved documents missing newly introduced fields.
- **Concurrency, Timing & Cleanup:** Double-clicks, rapid retries, optimistic Firestore transaction conflicts, page reloads mid-action, deterministic reducers using `turn.now` (never `Math.random()`), and listener/timer disposal on unmount or sign-out.
- **Layout & Input Boundaries:** Centered 16:9 landscape containment, compact viewports (`390×320`, `640×480`, `900×500`), Preview mode (`?display=preview`) bottom border, dialog hit targets and internal scrolling, focus restoration, IME composition, long strings, and Unicode.
- **Permissions & Failure States:** Non-allowlisted accounts, non-owner visitors (Personal Base), rejected writes, and offline/unavailable local `t3-link` helper.

## 4. Agent-Driven Requirement Verification

Before finalizing a commit, push, or PR description, the agent MUST verify that every user requirement is genuinely achieved end-to-end:

1. Map each requirement to its concrete code/asset path and exact verification evidence (automated test name + command output, or real emulator browser run).
2. Never claim a requirement is verified based only on reading code or mocking away the actual behavior under test.
3. Explicitly list any untested gap, environment limitation, or manual step still required (such as post-deploy real Google-session cloud smoke).
4. Complete every section of `.github/PULL_REQUEST_TEMPLATE.md` accurately before requesting maintainer review.
