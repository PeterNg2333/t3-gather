# Game systems behavior verification

These checks cover the existing Gather application. They do not modify the T3 host, installed package or compositor.

## Requirement map

Paths below are under `apps/client/` unless qualified otherwise. Run the complete pre-PR gate with `corepack pnpm verify:pr`; emulator-owning suites run sequentially.

| Requirement                                  | Implementation                                                                  | Runtime check and boundary                                                                                                                                                                                                                                        |
| -------------------------------------------- | ------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Update notes open once per version/account   | `src/plugins/auto-update/`, private `userState.updateLogRead`                   | `e2e/ui/update-log.spec.ts`: first impression, close/reload, second isolated client, manual reopen. Unit and adapter tests reject regressing receipts and preserve concurrent chat cursors.                                                                       |
| Own Farm summary once per page               | Core `game-runtime.service.ts`, Farm session                                    | `e2e/multiplayer/farm.spec.ts`: first entry, re-entry, refresh; unit tests cover account/room/owner keys and read-only counter exposure.                                                                                                                          |
| Visitors do not see owner logs/land controls | Farm overlay and session                                                        | Multiplayer Farm E2E checks hidden Activity, plow and locked-plot controls. Client reducers enforce gameplay permissions; Firestore enforces allowlist and room structure. Visits do not acknowledge the owner's activity cursor.                                 |
| Separate playable Pasture/Workshop scenes    | `FarmProductionScene`, `FarmPastureView`, `FarmWorkshopView`                    | `e2e/ui/farm-production.spec.ts`: adopt/feed/collect, pet, build/start/reload/collect/sell through scene objects. One shared job; stock999 and level/economy boundaries covered by production tests.                                                              |
| Reference-grounded artwork                   | `src/plugins/games/qq-farm/assets/`, sibling generation manifests               | Three backgrounds, two animals and nine toolbar icons generated through Gemini with actual supplied references. Full-size scene and light/dark sprite inspection; provenance records actual website/API routes. Incompatible OpenCode SVGs rejected and excluded. |
| Complete Traditional Chinese Farm UI         | Locale catalogs/helpers and production feedback                                 | `e2e/ui/farm-localization.spec.ts` opens animal/recipe contexts, Pond and decorations. `production-locale.test.ts` checks key/placeholder parity, live countdowns, stored activity and English default.                                                           |
| Readable, bounded compact UI                 | Fixed canvas, compact controls, inverse-scaled context panels, compact balances | Production E2E checks full/compact/Preview scene and panel containment, pointer trials, no horizontal panel overflow and at least 14px context text. Existing display-mode tests retain the clipped-input counterexample and chat/People separation.              |
| Personal status                              | Profile/member/session/directory/SelfChip                                       | `e2e/ui/profile-status.spec.ts` plus schema/session tests: empty/legacy,80-character limit, teammate visibility and reload.                                                                                                                                       |
| Renewable decorating income                  | Personal Base allowance/reducer and Firestore rules                             | `e2e/ui/personal-base.spec.ts`, unit and emulator checks:100 per rolling 24h, allowance balance1000, total2200 for resale; concurrent one-winner claim and immediate repeat rejection.                                                                            |
| Exact Farm operation presence                | Farm session, runtime action, RTDB schema/rules, lobby entity                   | Multiplayer E2E observes planting, local expiry and exit. Unit/security tests cover named actions, bounded timestamps, stale runtime disposal and rejected/background operations.                                                                                 |

## Verification limits

Keep run results and screenshots in ignored local evidence folders. Do not treat browser viewport tests as proof of native window rendering.

Before release, open the installed T3 standalone preview. Check the complete scene, chat row, translated contexts and bottom controls. Use source sizes900×500 and1280×800. Exercise animal care, processing and Farm exit through the shared page controls.

After deployment, compare the full public commit at `/version.json`. Run the saved-session cloud suite against that revision. Use an empty plot and remove its test crop. Preserve normal seed cost, XP and existing player progress.

Authentication supports multiple sessions. Single-session enforcement requires separate implementation and verification.
