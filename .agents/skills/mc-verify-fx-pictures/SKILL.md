---
name: mc-verify-fx-pictures
description: Verify drawn FX pictures, nearby aiming, bounded Firebase payloads, and picture persistence through the browser and emulator rules.
---

# Verify FX Pictures

Review GitHub Actions results for pictures, aimed pieces, skill caches, and Firebase effect rules.
Run this local harness only when the user explicitly requests local E2E for this task. Do not prompt for it.
Use Node 22.18+, Corepack, installed workspace dependencies, Java, and Playwright Chromium.
Keep all writes in the `demo-t3-gather` emulators.

## Run

From the repository root, run:

```powershell
node .agents/skills/mc-verify-fx-pictures/scripts/verify.ts
```

The harness uses ports 29000–29006.
Run one harness instance per worktree.
An existing generated config blocks another run.
If another process uses these ports, select a free base port:

```powershell
node .agents/skills/mc-verify-fx-pictures/scripts/verify.ts 30000
```

Do not stop another task's services.
The harness builds emulator rules and starts its own emulators.
Firebase stops these services when the child command exits.
Logs and the run manifest stay in `.state/fx-pictures/`.
`browser.json` retains test results and the skill network evidence attachment.
The harness copies browser screenshots to `.state/fx-pictures/screenshots/`.
Inspect the caster and teammate screenshots.
Confirm that the cup appears above the caster in both views.
Check the compact screenshot for readable text and reachable controls.

## Feature Map

| Entry point              | Action                                                                | Expected observation                                                                               | Evidence                                                      | Cleanup                                                   |
| ------------------------ | --------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- | --------------------------------------------------------- |
| `/ai` in the chat input  | Generate a cup with an empty first picture and a valid second picture | The layer uses the cup. Another browser receives the effect. Only the lazy body contains pictures. | `fx-pictures.spec.ts`, caster and teammate screenshots        | The effect body expires. Close the other browser context. |
| `/skill` in compact mode | Preview, Save, and reload a drawn skill                               | The saved picture and remapped sprite stay unchanged. The cooldown still applies.                  | `fx-pictures.spec.ts`, Firestore readback, compact screenshot | Close the browser context. Stop the emulators.            |
| Aimed effect renderer    | Aim left at zero, half, one, and two tiles                            | The wave endpoint follows the supplied target. Adjacent eruptions grow toward the target.          | `lobby-fx.layer.test.ts`                                      | Clear effect objects and timers.                          |
| RTDB write boundary      | Write scalar, sparse, oversized, and incomplete picture containers    | Every malformed write fails without consuming quota. Complete drawings from 8 to 16 cells succeed. | `fx-pictures.emulator.test.ts`                                | Dispose each isolated client. Stop the emulators.         |
| Effect and skill caches  | Repeat a cast or request for the same revision                        | Existing cache tests verify one fetch per key and bounded retained entries.                        | FX broadcast, skill feed, and cache unit results              | Dispose listeners and timers.                             |
| Skill effect and visual | Cast between two browsers, mute visuals, and reload | Damage works without visuals. Each missing part loads once. Teammate casts make no Firestore skill reads. | `skill-local-cache.spec.ts`, network attachment, Arena screenshot | Close both contexts. Disconnect clears the pointer. One cache pair stays per account. |
| T3 Link HTTP host        | Run the typed generation simulator                                    | Schema checks pass. Hostile origins and blank prompts fail.                                        | `generation.log`                                              | Close the ephemeral HTTP server.                          |

## Controlled Failures

The RTDB suite must reject a 100,000-character scalar at each picture container boundary.
It also rejects missing rows, extra rows, and sparse indexes.
The DTO suite supplies an empty first picture and checks both resulting sprite references.
The renderer suite aims left within one tile.
The skill suite rejects teammate Firestore reads.
The muted Arena case must take damage without a visual request.
The emulator suite rejects broad body reads and mismatched revisions.
Combat data retains server checks for power, damage, status, and cooldown.
The multi-tab case disconnects a second connection for the same account.
The remaining connection must cast from its existing publication without losing either shared body.
If old behavior returns, these checks fail with an assertion error.
Do not weaken assertions to accept the old behavior.

## Evidence Limits

The browser tests mock the local generator reply.
They use the real application, renderer, Firebase SDK, and emulator rules.
The HTTP harness uses a typed model simulator.
These runs do not prove live model quality or production database usage.
Old browser builds do not publish the new skill bodies. Reload clients after release.
Existing Firestore saves need no migration.
The local caches hold 64 effect revisions and 64 visual revisions.
Each cache persists across reloads. A new revision replaces the caster's RTDB body.
The browser reads each missing part once. It does not attach body listeners.
RTDB bandwidth and other Firestore features still share project quotas.
Each account retains only its latest shared effect and visual bodies.
There is no history or body subscription. New revisions replace these caches.
The payload tests measure JSON bytes, not TLS overhead or Firebase billing.
RTDB rules cannot cast wildcard keys to numbers.
Keep the explicit bounds for row indexes 8–15.
Run `pnpm verify:pr` for local checks. Confirm the full regression results in GitHub Actions.
