# Game systems behavior verification

## Baseline and scope

Last checked: 2026-12-08 JST, local working tree on top of `40c64e2b46b5f611ddf5659fc666da01dc315e80`.
That commit is the baseline, not a commit containing the uncommitted game-system integration or these checks. The previous validation record named `9757287`; `40c64e2` adds Farm write validation and batched T3 activity. The current tree additionally changes the lobby, avatars, asset library, bases, arena, Farm production and update history. Inspect both tracked differences and untracked files when reproducing this check.

Mode: behavior. Runtime checks use the actual React/Phaser client, Firebase SDK adapters and local Firebase Auth, Firestore and RTDB emulators (`demo-t3-gather`). No production writes, deployment, PR or commit were performed for this verification.

## Checks and code ownership

All entries below were last confirmed against the working tree above. Fully qualified paths are relative to the repository root; short `e2e/`, `tests/` and `scripts/` paths are under `apps/client/`. `E2E` means `corepack pnpm test:e2e`; `DB` means `corepack pnpm test:emulator`.

| Behavior                                                                                                                                  | Covered code                                                                                                                                                                        | Executable checks / command                                                                                                         | Bounds and assumptions                                                                                                                                                                                                          | Status                                           |
| ----------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| Single-row chat, history on focus, mentions only after `@`, outside-click collapse preserving drafts                                      | `apps/client/src/plugins/chat/`, `apps/client/src/ui/workbench/Dock.tsx`                                                                                                            | `e2e/ui/unified-input.spec.ts`, `e2e/multiplayer/office.spec.ts`; E2E                                                               | Local team accounts; T3/agent Q&A responses are stubbed, not live ACP verification                                                                                                                                              | In sync                                          |
| Compact lobby enlarges controls; map ends above the chat row; input, send and settings fit the actual viewport and receive pointer events | `engine/scenes/lobby-camera.helper.ts`, `plugins/lobby/LobbyStage.tsx`, `plugins/chat/composer.css`, `ui/workbench/Workbench.tsx`, `ui/workbench/dock.css` under `apps/client/src/` | `apps/client/e2e/ui/lobby-responsive.spec.ts`, `lobby-controls.spec.ts`; E2E                                                        | 1440×900, 900×500, 640×480, 390×320; webpage viewport, not the outer T3 window compositor                                                                                                                                       | Updated; layout and camera regressions corrected |
| Avatar and action-sheet upload, optional built-in fallback, shared scene artwork synchronization and restoration                          | `apps/client/src/plugins/lobby/ProfileForm.tsx`, `SceneObjectsPanel.tsx`, `apps/client/src/shared/assets/`, `apps/client/src/engine/avatar.ts`                                      | `e2e/ui/custom-artwork.spec.ts`; E2E. `scripts/verify-avatar-actions.mjs` from `apps/client/`                                       | Two emulator accounts; invalid SVG and wrong 256×320 pattern rejected; eight built-in outfits, five four-frame actions. AI generation itself is external and not tested                                                         | In sync                                          |
| Eight shared asset slots, bounded encoded images, deletion and stale-reference protection                                                 | `apps/client/src/kernel/host/asset-library.service.ts`, `apps/client/src/shared/data/asset-library.dto.ts`, `apps/firestore/firestore.rules.tmpl`                                   | `tests/kernel/firebase/asset-base.emulator.test.ts`, `tests/kernel/host/asset-library.service.test.ts`; DB and workspace unit tests | Eight slots, at most 32,768 encoded characters each. Tests cover server-side rejection and concurrent writes, not billing measurements                                                                                          | In sync                                          |
| Base ownership, purchase, placement, rotation, backgrounds and uploaded-furniture persistence                                             | `apps/client/src/plugins/games/personal-base/`, Firestore room validation                                                                                                           | `e2e/ui/personal-base.spec.ts`; E2E; asset/base emulator checks via DB                                                              | Owner edit, visitor view; separate 500-coin decorating budget, 24 pieces. Reload exercises persisted state                                                                                                                      | In sync                                          |
| Arena HP selection, two-player hits, knockout/respawn and boundary protection                                                             | `apps/client/src/plugins/lobby/ArenaPanel.tsx`, `lobby.service.ts`, `apps/client/src/shared/lobby/arena.helper.ts`                                                                  | `e2e/ui/arena.spec.ts`, lobby unit tests; E2E and workspace unit tests                                                              | HP 10–500; two local peers, client-simulated combat. Does not establish authoritative anti-cheat or real WAN latency                                                                                                            | In sync                                          |
| Farm uses one fixed 1280×720 scene/HUD scale, hides chat, preserves readable dialogs and keeps wallet clear of barn                       | `apps/client/src/engine/host.ts`, `apps/client/src/plugins/games/qq-farm/farm.module.ts`, `overlay/farm-canvas.css`, `scene/canvas-layout.helper.ts`                                | `e2e/ui/farm-preview.spec.ts`, `farm-responsive.spec.ts`, `farm-status.spec.ts`; E2E                                                | Actual canvas pixel dimensions and HUD bounds checked; desktop, compact and portrait. Portrait intentionally letterboxes                                                                                                        | In sync                                          |
| Crops, pasture, processing, fishing, decorations, social entry summary and lobby farming presence                                         | `apps/client/src/plugins/games/qq-farm/actions/`, `model/`, `scene/farm-session.service.ts`, `apps/client/src/plugins/lobby/lobby-entities.service.ts`                              | `e2e/ui/farm-production.spec.ts`, `e2e/multiplayer/farm.spec.ts`, Farm unit and emulator tests; E2E and DB                          | Advanced production fixtures seed only emulator state/timers. Harvest fixture ages a server-side test crop, not just browser time. Logs bounded at 20 records and pruned after seven days on mutation, not a background TTL job | In sync                                          |
| Unread Feature/Fix notes reopen until acknowledged; settings can reopen read notes                                                        | `apps/client/src/plugins/auto-update/`                                                                                                                                              | `e2e/ui/update-log.spec.ts`, `tests/plugins/auto-update/update-log.service.test.ts`; E2E and workspace unit tests                   | Per-account, per-browser local storage; not cross-device read synchronization                                                                                                                                                   | In sync                                          |
| Interactive Google popup login in the shared T3 preview                                                                                   | Firebase Auth sign-in surface                                                                                                                                                       | Manual preview attempt; automated `e2e/auth.spec.ts` separately                                                                     | Preview did not expose a controllable auth popup. Manual feature checks used an explicitly guarded emulator Google credential instead                                                                                           | Blocked for manual popup verification            |

## Preview host check

Status: verified in the existing T3 interactive Browser panel; the separate floating image compositor remains outside this repository's fix. The actual panel in Fill mode changed the Gather page from 539×772 to 1178×772 when the native Maximize panel control was used. The source page and the complete desktop window were both inspected. No `preview_resize` call, emulated viewport override, second T3 installation, or replacement demo page was used in this follow-up.

For future manual runs, open the existing Gather tab in T3's interactive Browser panel and use its native expand/restore controls. Compare the page dimensions with the displayed panel, then check input, send, map movement and Farm entry/exit. A page screenshot alone cannot certify the external pop-out compositor. Its earlier cropping observation is retained below and is not claimed fixed by Gather CSS.

## Earlier integration observations

The shared preview was initially in `fill` mode but reported a 1280×800 page viewport inside the smaller visible popup. The user's desktop screenshot showed the scaled map and cropped chat. At the webpage level, the chat was at y=730–788, inside the reported 800px height. Explicitly setting the page viewport to 900×500 selected the compact camera and placed the chat inside the visible page. This is a preview-host/page-size mismatch observation, not proof that the outer T3 popup resizes correctly in every mode. Do not use a page screenshot alone to claim the host compositor is fixed.

Manual interaction used a local account, Alice Manual. It shared the `alice@example.com` address with an automated fixture, so the first full-suite attempt against the reused emulator was interrupted after a name assertion received `Alice Manual` instead of `Alice`. This was test-state contamination, not product drift. Full-suite verification requires a fresh emulator process; keep that precondition rather than relaxing name assertions.

- Update notes opened on first entry, reopened after closing without acknowledgement and reloading, then stayed closed after Mark as read and a further reload.
- Typed `@`, selected All, sent a local message and observed history. Clicking the map collapsed history/mentions and blurred the input. Settings opened normally at 900×500.
- Opened the action pattern and English Nano Banana prompt, exercised Copy and built-in fallback, changed to Avatar 3 and observed the changed outfit in the lobby. This does not claim external clipboard interoperability or AI image generation.
- Bought a chair (500→460 decorating coins), moved it to column 9/row 5, rotated it 90 degrees, selected sunset, and uploaded SVG furniture (440 coins, 1/8 slots). Reload preserved the background, chair transform and custom image. Deleted the uploaded fixture through the UI.
- Entered Farm, observed the zero-visitor summary and absent chat. Planted White Radish. Its live countdown changed from 0:05:01 at 01:00:05 JST to 0:04:43 at 01:00:23 JST without changing browser time. Level-1 pasture adoption and workshop construction were disabled.
- Caught a Pond carp through the pond UI: 500→482 coins, collection count 1 and a disabled five-minute cooldown. At 640×480, scene and HUD both measured 624×351 at (8,80.5); the wallet ended at x=248.51 and barn started at x=494.72. Also inspected 900×500 and 1440×900 Farm views.
- Let the watered radish mature on real elapsed time, harvested it through the plot UI, reloaded and confirmed 13 radishes in the barn. Sold them for 221 coins (482→703) and cleared the withered crop. The temporary plot ended empty; normal prices and XP rules were unchanged.
- Set maximum HP to 30 outside the arena, walked into the arena using map clicks, observed 30/30 HP and confirmed HP editing became disabled. Two-player damage, knockout and respawn are covered by the browser scenario, not claimed as a manual two-person session.

Local screenshots are under `output/manual-verification/` (ignored artifacts). They supplement the interaction record; they do not replace the real viewport and pointer checks.

## Regression evidence

The existing lobby controls and unified-input checks passed unchanged (3/3), despite the compact layout defects. New assertions then failed before the correction:

- At 900×500, input and settings measured 44px rather than the required compact 48px.
- At 900×500 and 640×480, the Office status intersected the chat bar.

The initial correction enlarged chat controls in compact viewports and lifted Office status above the chat. The seven responsive checks and three existing lobby/chat checks then passed (10/10). The follow-up below replaces the overlay with a dedicated chat row; the map now measures the remaining space.

The controlled counterexample translates the chat bar below the viewport at runtime. Playwright `toBeVisible()` still passes, but the new viewport and five-point hit checks both reject it. Restoring the original style recovers usability. No product source is mutated by that counterexample. This guards against weakening the check to visibility alone.

## Reproduction commands

From the repository root, with no competing test servers on the emulator ports:

```powershell
corepack pnpm test
corepack pnpm check
corepack pnpm lint
corepack pnpm format:check
corepack pnpm test:emulator
corepack pnpm test:e2e
```

For the focused responsive regression with emulators already running (leaving a manual server on 5174 untouched):

```powershell
$env:E2E_PORT='5176'
corepack pnpm --filter @t3-gather/client exec playwright test e2e/ui/lobby-responsive.spec.ts e2e/ui/lobby-controls.spec.ts e2e/ui/unified-input.spec.ts
```

Do not run the emulator-owning root commands alongside an existing emulator instance. Run database and E2E suites sequentially: security tests intentionally reset shared emulator state. Restart the emulators between manual sessions and the full E2E suite; fixed fixture emails, profiles, plots and logs must start clean. The focused responsive command can reuse the emulator only when its fixture account is unchanged.

## Earlier integration run

| Command                                                                                | Result                                                                                      |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `corepack pnpm test`                                                                   | Passed across the workspace; client 287/287 tests in 56 files                               |
| `corepack pnpm check`                                                                  | Passed                                                                                      |
| `corepack pnpm lint`                                                                   | Passed, including dependency boundaries                                                     |
| `corepack pnpm format:check`                                                           | Passed; the two verification Markdown files were also checked explicitly                    |
| `corepack pnpm build`                                                                  | Passed; existing bundle-size and mixed Phaser import warnings remain                        |
| `corepack pnpm test:emulator`                                                          | Fresh emulators: 40/40 security tests and 54/54 client emulator tests in 8 files            |
| `corepack pnpm test:e2e`                                                               | Fresh emulators: 31/31 browser scenarios, 4.6 minutes, no retries                           |
| `corepack pnpm --filter @t3-gather/client exec node scripts/verify-avatar-actions.mjs` | 160 nonempty frames, eight outfits, five animated action rows each; contact sheet inspected |

The final E2E run includes the seven new responsive checks, the controlled clipped-composer counterexample, real Google emulator popup authentication, eight-player synchronization, two-player combat, artwork propagation, base persistence and Farm production. Its automatic popup checks do not remove the separate manual shared-preview limitation.

The manual preview tab and this run's Vite/emulator processes were closed. Screenshots and selected checked-file SHA-256 values are in `output/manual-verification/`; these are local ignored artifacts. The verified implementation remains uncommitted on the stated baseline. Local evidence does not establish production deployment or Google sign-in on a real device.

## Gather layout follow-up — 2026-12-08 JST

Scope: existing Gather product code only. `Workbench.tsx` places the chat row in normal flex layout beneath the stage. `dock.css` retains a single row and a safe bottom margin. `LobbyStage.tsx` anchors status inside the remaining map, and `GameLayer.tsx` no longer reserves the chat space a second time. The camera preserves the skin's preferred desktop zoom and increases it in compact views. The update log includes these fixes.

Failing-before evidence:

- The desktop camera test received 1.08 instead of the skin's 1.5 zoom.
- The 640×480 browser regression failed because the canvas extended beneath the chat row.

Passing-after evidence:

- 15/15 focused unit tests: `corepack pnpm --filter @t3-gather/client test tests/engine/lobby-camera.test.ts tests/engine/lobby-scene.test.ts tests/engine/host.test.ts`.
- 13/13 relevant E2E scenarios across `lobby-responsive`, `lobby-controls`, `unified-input`, `personal-base`, `farm-preview` and `farm-responsive`. The first run passed 12; the Farm fixture guard correctly rejected missing `FIRESTORE_EMULATOR_HOST` and `GCLOUD_PROJECT`. Only that test's leftover Grace crop was cleared in the local emulator, then the Farm case passed with `127.0.0.1:8080` and `demo-t3-gather` set. No guard or product rule was weakened.
- The update-log service (2/2) and unread update-log E2E (1/1) passed after adding the new fix notes.
- Client TypeScript checks, scoped ESLint, formatting and the production build passed. Existing bundle warnings remain. The earlier full database and integration suites above were not rerun for this layout-only change.

Manual check used the actual Gather application at local port 5173 inside the installed T3 Browser panel, with a separate `preview@team.example.com` emulator account. In the compact panel, the page was 539×772, map 539×702, and the 48px message input occupied y=709–757. In the expanded panel, the page was 1178×772, map 1178×702, and the chat row occupied y=702–760. The map bottom and chat top aligned in both modes; native desktop captures showed the complete input and settings controls. Typed `@`, selected All, sent a local message and read it in history. Clicking the map moved the character, blurred the input and hid history/mentions. Settings and Farm opened through their normal UI. Farm hid the entire chat row and retained its contained canvas. Restoring the actual panel to 539?772 produced a 523?294.1875 Farm canvas with the HUD still inside it; exiting Farm restored the chat row and resized the lobby map.

The page dimensions above came from the real T3 panel, not `page.setViewportSize`. Automated tests additionally cover 1440×900, 900×500, 640×480 and 390×320 and reject a deliberately clipped composer. This follow-up does not claim to repair the installed T3 floating-window image compositor.

## Release gate — 2026-12-08 JST

Fresh checks after the final source edits passed:

| Command                                                                                | Result                                                                          |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `corepack pnpm test`                                                                   | 319 tests: 288 client, 17 T3 link, 14 Firestore tooling                         |
| `corepack pnpm check`                                                                  | Passed                                                                          |
| `corepack pnpm lint`                                                                   | Passed; 348 modules, no dependency violations                                   |
| `corepack pnpm format:check`                                                           | Passed                                                                          |
| `corepack pnpm build`                                                                  | Passed; bundle-size and mixed Phaser import warnings remain                     |
| `corepack pnpm test:emulator`                                                          | 40 security and 54 client emulator tests passed                                 |
| `corepack pnpm test:e2e`                                                               | 31/31 passed in 4.7 minutes, fresh emulators, no retries                        |
| `corepack pnpm --filter @t3-gather/client exec node scripts/verify-avatar-actions.mjs` | 160 frames across eight outfits and five action rows                            |
| `maintainable-check check --root . --json`                                             | 534 files checked; zero errors, 44 warnings (26 complexity, 10 depth, 8 length) |

Import paths and declared source directories were corrected without suppressing rules. The release's staged source, tests and documentation were scanned for local-only files and credential patterns; no matches were found. Test servers and emulators shut down, with no listeners remaining on 5173, 5174, 8080, 9000, 9099 or 4400. Saved cloud login state stays ignored and unchanged.

The pre-push production baseline reported commit `40c64e2b46b5f611ddf5659fc666da01dc315e80`. These local results do not establish deployment. After the existing main-branch workflow succeeds, verify the new full SHA at `/version.json`, run `E2E_RELEASE_SHA=<new SHA> corepack pnpm test:e2e:cloud`, and repeat chat, settings and Farm entry/exit in the actual shared preview. The known feature gaps are listed in [Game systems](../game-systems.md#release-scope-and-remaining-gaps--2026-12-08-jst). Keep post-deploy evidence in the release response and local ignored logs to avoid triggering a second deployment for a documentation-only commit.

## Landscape containment follow-up — 2026-12-08 JST

Acceptance now requires both the web page and the existing T3 standalone floating preview to show the complete landscape page. Dark borders on any side are acceptable. Gather uses a centered 16:9 frame containing the map and chat row, with no document overflow. Dialogs scroll within the available viewport. Settings and chat popups use the actual input/control position to bound their height. Farm uses fractional container bounds so its scene and HUD remain aligned.

The deployment workflow for integration commit `eb3055811ae0847eab922f202cc2d6954808ae1d` was cancelled before deployment when the floating-window defect was reported. Do not push this follow-up to the deploy-triggering branch until the actual floating preview passes; browser viewport tests alone are insufficient.

Local evidence after the landscape changes:

- Six host sizes (1440×900, 900×500, 640×480, 390×320, 539×772 and 390×844) verify the contained 16:9 frame, centered borders, no page scrolling, separate map/chat bounds and usable controls. The existing negative case still rejects a deliberately clipped input.
- The 390×320 case initially rejected an offscreen `@All` option. The recipient list had overridden the shared popup height limit; applying that same measured limit to the list fixed the failure without changing the assertion.
- Focused browser checks passed 16/16 across lobby responsiveness, unified chat, Farm preview and panel dialogs. The update-log entry/acknowledgement/reopen check passed 1/1 after adding these release notes.
- Workspace unit tests, type checks, lint, format checks and build passed. Maintainable check reported 535 files, zero errors and 44 warnings. The earlier full database suite remains the evidence for the unchanged persistence implementation.
- The actual local Gather preview reported a 900×500 viewport, an 888.883×499.992 landscape frame, and a chat bar ending at y=491.992 with a 48px input. These measurements establish the page layout, not the native window's image compositor.

The final scope is Gather only. Webpage mode uses the available viewport. Preview mode (`?display=preview`, also selectable in Settings) reserves a bottom border of at least 56px or 18% of viewport height. The map, chat and dialogs fit above that border. This is an application layout accommodation for floating viewers; it does not alter their compositor or require a host restart. The existing T3 source and installed package are unchanged.

The actual unmodified installed T3 standalone preview was opened through its existing "Open separate preview window" control. At a 900×500 source viewport, its native 544×303 window showed the complete landscape frame, full input, send/settings buttons and black bottom border. Typing `@` in that same Gather page displayed the bounded recipient list in the floating window. Chat history and Settings also remained fully inside the frame. Clicking the map moved the character, dismissed history and retained the draft. Farm entry hid chat, its entry summary closed normally, and its bottom Friends control opened the friends dialog. Exit restored chat. A second actual source size of 1280×800 retained the complete Farm and bottom toolbar in a native 533×335 floating window. Switching back to Webpage mode restored the full available content height; switching to Preview again restored the border without navigation or sign-out. Guest interactions used the shared preview controls, with their visible results inspected in the native floating window.

The Farm exit check exposed a stale expanded Settings state. Unmounting the chat dock while Farm is active now resets that state and restores a closed, correctly positioned Settings popup on exit.

Final Gather-only checks passed after the last source change:

- 24/24 E2E checks across `display-mode`, `lobby-responsive`, `unified-input`, `farm-preview`, `panel-dialog` and `update-log`, no retries. The seven new display-mode scenarios cover both modes at 900×500, 1280×800 and 320×568, including popup hit targets and URL/reload persistence.
- 319 workspace unit tests, type checks, lint, format and production build. Existing bundle warnings remain.
- Maintainable check: 537 files, zero errors, 44 warnings. An unnecessary single-use test helper was inlined; no rule was suppressed.

Production was rechecked before this follow-up push and still reported `40c64e2b46b5f611ddf5659fc666da01dc315e80`. Public deployment and post-deploy verification remain a separate gate; local success does not establish the public version.

## Final containment and harness correction — 2026-12-08 JST

The workflow for `39c250918a3c6ff7427611019fb841a7ea8f8626` was cancelled before deployment after its eight-player scenario exposed a real panel overlap. The People dialog was positioned against the outer viewport rather than the centered landscape frame; at 640×480 its bottom covered the chat Send button. The same failure reproduced locally. Moving `PanelDialog` inside the landscape section and bounding its width to that section fixes the product defect. The six display-mode size cases now open People after returning from Farm and assert panel containment, separation from chat, and five-point hit testing plus a trial click on Send. These checks retain the existing full-page and popup invariants.

With that product correction, a fresh-emulator full E2E run passed 40/40 in 6.1 minutes with no retries, including the eight-player chat/private-message flow, arena and artwork scenarios. Workspace unit tests, type checks, lint, formatting and build passed; existing bundle warnings remain.

The cancelled CI run also overshot two one-tile keyboard legs in arena/artwork tests. `walkLobbyTo` started observer registration asynchronously while issuing keydown independently; the observer could miss the early release point. Movement deliberately finishes an active tile after keyup. The harness now registers its observer and dispatches keydown in the same browser evaluation, releases on timeout, and waits for exact equality even on its near-target path. The final exact `toBe(target)` assertion and production movement logic are unchanged. This corrects a harness ordering hazard rather than accepting an adjacent tile as success.

Repeating both scenarios three times confirmed all movement legs but exposed retained test uploads: the third artwork run reached the real eight-asset quota. The artwork scenario now deletes its three named uploads through the library after restoring the shared scene and built-in avatar/actions. The production quota and assertions are unchanged.

After the final harness changes, the fresh-emulator arena/artwork run with `--repeat-each=3 --retries=0` passed 6/6 in 4.0 minutes. The 319 workspace unit tests, type checks, lint, formatting and production build passed again. Maintainable check reported 537 files, zero errors and 44 warnings. Test servers stopped with no listeners on the six local test ports. Saved cloud credentials remain ignored and unchanged.

Post-deploy checks must still match the final pushed SHA, run the saved real-account cloud suite, and inspect the complete public Gather page in the existing standalone floating preview. Local tests alone do not establish production readiness.
