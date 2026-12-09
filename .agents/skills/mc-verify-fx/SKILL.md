---
name: mc-verify-fx
description: >-
  Project-local real-surface verification skill for /ai lobby effects, /skill
  PvP skill generation, Arena skill combat, Firebase RTDB/Firestore rule
  boundaries, and the local apps/t3-link HTTP generation helper.
---

# Verify FX, Skills, and T3 Generation

Run this skill after any change to `apps/client/src/plugins/lobby/{fx,skill,arena,command,cache}/`, `apps/client/src/shared/lobby/{fx,skill,arena}/`, `apps/client/src/engine/{fx,skill}/`, `apps/client/src/kernel/firebase/{effect,shot,skill}-channel.service.ts`, `apps/firestore/{firestore.rules.tmpl,database.rules.tmpl.json}`, or `apps/t3-link/`.

## 1. Real Application Surfaces and Isolation

- **Browser + Firebase Emulators:** Vite client (`http://127.0.0.1:5174`) connected to `demo-t3-gather` local emulators (Auth `9099`, Firestore `8080`, RTDB `9000`). Stop manually started emulators before running automated suites.
- **Local T3 Link Helper (`apps/t3-link/`):** Node 22.18+ TypeScript HTTP host bound to `127.0.0.1:17879` with a strongly typed CLI simulator (`apps/t3-link/simulation/t3-cli.simulator.ts`) and optional `--live` mode against an installed local `t3` CLI.
- **Data isolation:** All automated runs target `demo-t3-gather` or loopback HTTP ports (`0` / `17879`). No production Firebase writes occur.

## 2. Feature Verification Map

| Feature                            | Entry Point                                                  | Action                                                                                                                                | Expected Observation                                                                                                                                                                      | Evidence to Capture                                                              | Cleanup                                                 |
| ---------------------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------- |
| `/ai` lobby effects                | Unified chat input in lobby                                  | Link T3, run `/ai <prompt>`, retry invalid reply once, cast again inside 60 s                                                         | Effect plays for everyone, prompt stays out of chat, second cast within 60 s is blocked, pointer/body clear after playback                                                                | Playwright `fx-commands.spec.ts` exit code and pass count                        | `firebase emulators:exec` stops emulators automatically |
| `/skill` generator & save          | Unified chat input in lobby                                  | Run `/skill <prompt>`, click **Reroll**, click **Save**, then run `/skill` again                                                      | Preview updates on reroll, save writes `skills/{uid}` with `revision + 1`, next `/skill` shows 10-minute cooldown                                                                         | Playwright `fx-commands.spec.ts` + `security.emulator.mjs` exit codes            | Emulators stop automatically                            |
| Arena skill & projectile isolation | Lobby Arena (`x: 11..20, y: 17..21`) + key `4` / projectiles | Throw projectile on `/fx/{uid}` and cast skill on `/skillFx/{uid}`, test self-buff inside vs outside Arena, test multi-hit status cap | Neither feed overwrites the other, defence/buff skills do not apply outside Arena, status applies once per cast, knockback scales with magnitude                                          | `presence.emulator.test.ts`, `arena-skill.test.ts`, `arena.spec.ts` results      | Emulators stop automatically                            |
| Firebase & schema contracts        | `apps/firestore/` + `apps/client/tests/shared/lobby/`        | Run unit contract tests and emulator rules suite                                                                                      | RTDB `/fx`, `/skillFx`, `/aifx`, `/aifxBody`, `/aifxQuota` and Firestore `skills/{uid}` reject forged, over-budget, or early writes                                                       | `fx-rules-contract`, `skill-rules-contract`, `security.emulator.mjs` counts      | Emulators stop automatically                            |
| `t3-link` generation HTTP surface  | `apps/t3-link/simulation/verify-generation.ts`               | Run typed simulator (or `--live`) against real `LinkHttpHost` + `GenerationService`                                                   | `GET /gen/config` reports readiness, `POST /gen/ask` returns schema-valid effect/skill payloads, hostile Origin returns `403`, blank prompt returns `400`, `T3_NEEDS_INPUT` maps to `503` | `verify:gen` stdout and exit code `0`                                            | Ephemeral HTTP server closes in `finally`               |
| Drawn pictures and nearby aiming   | `/ai`, `/skill`, and RTDB picture writes                     | Cast a drawn cup, Save and reload a drawn skill, then test malformed containers                                                       | Pictures stay in the lazy body. Sprite references survive cleaning. Nearby aim points stay valid. Oversized scalars fail.                                                                 | `fx-pictures.spec.ts`, `fx-pictures.emulator.test.ts`, and renderer unit results | Close browser contexts and stop the emulators           |

## 3. Run the Verification Commands

1. **TypeScript, lint, unit tests, and HTTP generation harness for `apps/t3-link`:**

   ```powershell
   pnpm --filter @t3-gather/t3-link check
   pnpm --filter @t3-gather/t3-link lint
   pnpm --filter @t3-gather/t3-link test
   pnpm --filter @t3-gather/t3-link verify:gen
   ```

   To verify against a real local T3 CLI (when `GATHER_T3_GEN_PROJECT` or `GATHER_T3_GEN_THREAD_ID` is configured in `apps/t3-link/.env.local`):

   ```powershell
   pnpm --filter @t3-gather/t3-link exec node --env-file-if-exists=.env.local simulation/verify-generation.ts --live
   ```

2. **Client unit and rules-contract checks:**

   ```powershell
   pnpm --filter @t3-gather/client exec vitest run --project unit tests/shared/lobby tests/plugins/lobby tests/plugins/t3-link
   ```

3. **Firebase rules & RTDB/Firestore emulator integration:**

   ```powershell
   pnpm test:emulator
   ```

4. **Real browser E2E (`fx-commands` and `arena`):**

   ```powershell
   pnpm --filter @t3-gather/firestore rules:build:emulator
   pnpm --filter @t3-gather/firestore exec firebase emulators:exec --project demo-t3-gather --only auth,firestore,database "pnpm --filter @t3-gather/client exec playwright test e2e/ui/fx-commands.spec.ts e2e/ui/arena.spec.ts"
   ```

## 4. Controlled Failing-Case Check

Before trusting a modified check, verify at least one controlled failing case fails for the right reason:

- **HTTP origin / prompt guard:** Confirmed by `verify:gen` sending `Origin: https://evil.example` (must return `403`) and blank prompt (must return `400`).
- **RTDB channel separation:** Confirmed by `security.emulator.mjs` writing `{ k: 'skill', s: 1 }` to `/fx/{uid}` (must be denied) and `{ k: 'fire' }` to `/skillFx/{uid}` (must be denied).
- **Arena status gate:** Confirmed by `arena-skill.test.ts` invoking `applySelfStatus()` outside the Arena (active effects must remain empty).
- **Skill cooldown / power budget:** Confirmed by `security.emulator.mjs` saving 5 seconds short of 10 minutes or 1 ms below cooldown budget (must be denied).

## 5. Maintain Verification (`$mc-maintain-verification`)

For picture changes, run the isolated harness in [mc-verify-fx-pictures](../mc-verify-fx-pictures/SKILL.md).
This harness also runs the existing command E2E and cache checks.
It verifies separate skill effects and visuals through real browser network requests.
Teammate casts must not read Firestore skill documents.
Muted viewers must take damage without requesting visual data.
The generator reply is mocked in browser tests.
Live model output requires the separate `--live` command above.

When covered files change:

1. Run the existing checks above before editing any test assertions.
2. Record each check as **in sync**, **updated** (expected behavior intentionally changed), **bug** (product regression—fix product code), or **blocked** (missing local Java/T3 environment).
3. Update `apps/client/e2e/verification/fx-commands.verify.json` when intentional behavior changes, and re-run all affected suites to confirm pass counts.
