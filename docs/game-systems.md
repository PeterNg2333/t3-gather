# Gather game systems

## Player controls

- Web pages and previews contain the same centered 16:9 landscape frame. Extra space remains a dark border on any side; the map and chat row stay inside the frame. Enable Preview mode in Settings or open `/?display=preview` to reserve an additional bottom border for floating previews. Switching it off returns to Webpage mode. The URL preserves the choice on reload. Dialogs use the available content area and scroll internally when needed.
- The lobby has one chat row and a Settings gear. Focusing the input opens recent messages. Type `@` to select All, a teammate, T3, or an agent. Clicking the map, moving focus away, or pressing Escape collapses chat.
- Settings contains profile, people, themes, games, arena settings, update history, and sign-out. The Farm hides the entire Gather bar.
- Walk south to the Art workshop and press E to open scene artwork. The My Base portal opens your personal room. The garden portal opens Farm.
- The marked southern arena enables duels. Choose 10–500 maximum HP in Settings before entering. Keys 1–3 choose a projectile; click to aim or press Space to shoot. Hits remove 10 HP, and a knockout prevents shooting for three seconds before respawn. Arena projectiles do not damage players outside the area.
- Interacting with the garden cat produces a character action and a heart. Players in Farm remain visible near the lobby garden with a farming action.

## Avatars and uploaded assets

Each account has eight shared asset slots. Each PNG data URL is limited to 32,768 characters, for at most 256 KiB of encoded image data per account. Avatar, animation, furniture, and background uploads consume the same quota. The image preparation step bounds dimensions and rejects a file that cannot fit. Firestore validates every slot independently; concurrent uploads use a transaction. Delete an asset to reclaim its slot. References have unique IDs, so a new upload in a recycled slot cannot reactivate an old reference.

Static SVG/PNG source uploads are rasterized before storage. Optional action sheets have four columns and five rows of 64×64 cells (256×320 total): idle, walk, interact, farm, celebrate. Align feet at y=58 within each cell. The upload UI includes a copyable English Nano Banana prompt. Skipping a sheet retains built-in actions or gentle pose effects. Default avatars generate a complete cached action sheet from their existing outfit, preserving the character artwork.

Artwork lives in `assetLibraries/{uid}`. Profiles and scene objects store references. The team directory resolves avatar references for all callers; the lobby resolves scene references. Legacy inline artwork is readable, but new uploads must use the shared quota. Library subscriptions are closed when they are no longer needed.

## Personal base

My Base is a separate game plugin using the existing Gather room API. Each owner has a 12×8 placement grid, up to 24 furniture items, and an initial budget of 500 decorating coins. This budget is separate from Farm coins. Furniture can be moved, rotated, and resold for half its price. Backgrounds and uploaded furniture use the same account asset library. Visitors can view a room; only its owner can edit it. Room rules validate purchases, movement, and resale without a server process or periodic writes.

## Farm

Scene and HUD share a contained 1280×720 canvas. Compact controls use larger logical sizes, while dialogs stay in viewport coordinates. Portrait layouts intentionally letterbox the canvas to retain the same proportions. Farm tools have accessible names and contextual hints even when their visible controls are icons.

Starter crops grow in 5–15 minutes. Cows and cats unlock at level 2. Cow feed lasts an hour and supports a 15-minute milk cycle. Workshops turn milk, strawberries, or flowers into products worth twice their ingredient sale value. Production uses one timed job; collecting it consumes the job, so retries cannot collect it twice. Fishing consumes bait, has a five-minute cooldown, and records discoveries in a three-species collection. Higher levels unlock rare fish, the upgraded workshop, and expensive decorations.

All production uses the existing Firestore game-room transaction boundary. Time is evaluated when reading or performing an action; no crop/production tick is written to the database. The room remains compatible with farms without production/social fields; new fields are initialized only for the affected player. Stock is capped at 999 per product, total players at 50, and the activity log at 20 entries. Entries older than seven days are removed on the next entry/log mutation, without a background job. Visits are deduplicated for five minutes. Entering Farm shows visitor counts, interactions, and theft since the last visit.

## Update history

The auto-update plugin owns versioned Feature/Fix release notes. An unread release opens on startup. Closing it without acknowledgement keeps it unread for the next startup. Mark as read records the release ID per account in browser storage. Settings can reopen the history. This flag is specific to a browser; clearing site storage makes the release unread again. Existing build-version polling still offers a manual reload and does not interrupt an active game.

## Verification

### Release scope and remaining gaps — 2026-12-08 JST

The seven requested systems have implementations, but this release does not complete every requested detail:

- Settings shows the account's connection state; an editable personal status is not implemented.
- Clothing is selected as complete outfits. Default action sheets animate existing artwork, and custom sheets must follow the fixed pattern above. Layered clothing, arbitrary animation formats and external Nano Banana output quality are not covered.
- Decorating starts with a separate 500-coin budget and supports resale; there is no recurring source of decorating coins.
- Combat is peer-client simulated. Presence validation bounds HP but does not provide an authoritative anti-cheat server.
- Farm currently contains two animals, three recipes, three fish species and two premium decorations. Long-term economy balance is unproven. Lobby presence shows a generic farming action rather than mirroring each operation.
- Activity retention is enforced on entry/write, and update acknowledgements are local to each browser.
- Gather's Preview mode reserves a bottom border so the complete landscape page fits in the existing T3 floating window. It was checked in the unchanged installed T3 at two source sizes; the host compositor itself is unchanged.

The release gate uses the existing main-branch CI/CD pipeline to deploy client and database rules together. Post-deploy acceptance must compare the public version's full commit SHA and run the saved-session cloud suite. That suite uses one empty plot and removes its test crop; normal seed cost and planting XP remain. Do not overwrite existing crops, reset player progress or edit saved Google credentials.

Run from the repository root:

```powershell
corepack pnpm check
corepack pnpm lint
corepack pnpm test
corepack pnpm format:check
corepack pnpm test:emulator
corepack pnpm test:e2e
corepack pnpm build
corepack pnpm --filter @t3-gather/client exec node scripts/verify-avatar-actions.mjs
```

The emulator suite exercises quota enforcement, base ownership/economics, Farm production, and existing security boundaries through the real data adapters. Browser scenarios under `apps/client/e2e/ui/` cover chat focus, unread updates, two-player arena combat, artwork, base persistence, Farm production, and canvas scaling. Browser tests use isolated local Google emulator accounts. Production deployment and real-device verification are separate release steps.

Earlier integration validation passed TypeScript, lint/dependency boundaries, formatting, the production build, and workspace unit tests (including 287 client tests). All 40 security tests and 54 client emulator tests passed, including the 50-player Farm transaction case, delayed summary cursors, asset quota, and base ownership.

The final fresh-emulator browser run passed all 31 scenarios, including seven new responsive regression checks and a controlled clipped-input counterexample.

The current behavior map, baseline, manual observations, controlled counterexamples, commands and verification limits are maintained in [Game systems behavior verification](verification/game-systems.md). It separates webpage viewport checks from the surrounding T3 preview window and records the compact controls/status regression. Farm checks measure the actual 1280×720 canvas against its HUD. Harvest tests age only emulator fixtures; manual verification also exercised a naturally growing crop through harvest, reload and sale. The avatar verifier rendered 160 frames across eight built-in outfits.

Arena hit simulation follows the existing lightweight peer-client model. HP is bounded by presence rules, but this is a social minigame without a trusted authoritative combat server. Farming and decorating use transactional persisted state and action-scoped database validation.
