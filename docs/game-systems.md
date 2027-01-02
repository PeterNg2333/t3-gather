# Gather Game Systems

## Player Controls & Viewport

- Web pages and previews render inside a centered 16:9 landscape frame. Extra space remains a dark border; the map and chat row stay inside the frame. Enable **Preview mode** in Settings or open `/?display=preview` to reserve an additional bottom border for floating previews. Dialogs stay bounded within the frame and scroll internally when needed.
- The lobby has a single chat row and a Settings gear. Focusing the input opens recent messages; typing `@` selects All, a teammate, `T3`, or `agent`. Clicking the map, moving focus away, or pressing Escape collapses chat while preserving drafts.
- Settings contains profile, people, themes, games, arena settings, update history, and sign-out. Entering Farm hides the Gather bar.
- Profile includes an optional personal status (up to 80 characters), visible to teammates and retained after reload. It is separate from connection state.
- Walk south to the Art workshop and press `E` to open **Scene artwork**. The **My Base** portal opens your personal decorating room. The garden portal opens **Farm**.
- The marked southern arena enables peer-client duels. Choose 10–500 maximum HP in Settings before entering. Keys `1`–`3` select a projectile; click to aim or press Space to shoot. Hits remove 10 HP, and a knockout prevents shooting for three seconds before respawn. Arena projectiles do not damage players outside the arena. Press `4` to cast the skill that you saved with `/skill`. In the Arena, a skill cast can hit other Arena players. The player who is hit calculates the damage and the status effects. See `docs/t3-link.md`.
- Interacting with the garden cat triggers an action and heart reaction. Players inside Farm appear near the lobby garden with a farming action.

## Avatars & Uploaded Assets

Each account has **8 shared asset slots**, with each rasterized PNG data URL capped at **32,768 characters** (at most 256 KiB of encoded image data per account). Avatar, action-sheet, furniture, and background uploads share this quota. Firestore validates every slot independently and concurrent uploads use transactions. Deleting an asset reclaims its slot; unique asset IDs prevent recycled slots from reactivating stale references.

Static SVG/PNG uploads are rasterized before storage (see [Custom artwork and actions](custom-artwork-and-actions.md) for SVG sanitization and interaction declarations). Optional action sheets use 4 columns × 5 rows of 64×64 cells (256×320 total: idle, walk, interact, farm, celebrate) with feet aligned at `y = 58`. Default avatars generate cached action sheets from their built-in outfits.

Artwork is stored in `assetLibraries/{uid}`; profiles and scene objects store references. Legacy inline images remain readable, while new uploads must use the shared quota.

## Personal Base

**My Base** (`apps/client/src/plugins/games/personal-base/`) is a standalone game plugin using the generic `GameRoom` API:

- Each owner has a 12×8 placement grid, up to 24 placed furniture items, and an initial 500-coin decorating budget (separate from Farm coins).
- The shop grants up to 100 decorating coins per rolling 24 hours, capped at a 1,000-coin allowance balance. Missed days do not accumulate. A 2,200-coin total balance limit preserves furniture resale headroom. Claims use the transaction/request clock and concurrent claims cannot collect twice.
- Furniture can be bought, moved, rotated, and resold for half its price. Backgrounds and uploaded furniture draw from the account's shared asset library.
- Visitors can view a base; only the owner can edit it. Firestore rules validate ownership, purchases, movement, and resale without a backend server.

## Farm (`qq-farm`)

**Farm** (`apps/client/src/plugins/games/qq-farm/`) is a zero-core-edit `layout: 'scene'` plugin with a Phaser scene (`scene/FarmScene.ts`) and lazy React overlay (`overlay/FarmOverlay.tsx`) sharing a contained 1280×720 canvas (portrait viewports letterbox intentionally).

Farm, Pasture and Workshop use separate full-canvas illustrated scenes grounded in the three supplied game references. Click an animal for care, or a physical Workshop station for its recipe and batch. One small context panel opens at a time; inverse scaling keeps its body text at 16 screen pixels in compact Preview. It is clamped inside the displayed Farm canvas and scrolls internally. Escape or empty scenery closes it. Visitors can inspect these scenes without owner actions. Traditional Chinese covers production controls, item names, countdowns, activity and feedback; English remains the default.

Original Gemini backgrounds, two animal sprites and nine tool illustrations have per-image generation manifests with actual route/mode, prompts, reference hashes and output hashes. Website-generated images do not claim an unexposed model version. Rejected API output and incompatible OpenCode SVGs are excluded from production assets. See [Farm UI reference](farm-ui-reference.md) and `assets/farm-scene-art.md` for provenance and placement.

### Concurrency & State Validation

- **Single Shared Room (`gameRooms/qq-farm__team-farm`)**: All teammates share one document updated via optimistic-concurrency transactions (`revision + 1`) so cross-player actions (stealing, guard dog catches, help rewards) commit atomically (~5.5 KB/player, capped at 50 players).
- **Deterministic Pure Reducers (`actions/farm.service.ts`)**: All transitions take `(current, action, turn) => nextState` using `turn.now` exclusively. Field hazards (dryness, weeds, pests) and guard dog rolls (FNV-1a hash) are deterministic—never `Math.random()`—and require no background cron jobs.
- **Basic Firestore Structural Rules**: Among trusted allowlisted teammates, Firestore Rules enforce allowlist access, `revision + 1` atomic updates, `schemaVersion == 1`, the 50-player cap, actor UID identity, and no deleting other players. Client reducers and `zod/mini` schemas own gameplay rules without duplicating game math in Security Rules. Older saves missing new keys initialize them to zero only for the acting player.

### Gameplay, Economy & Production

- **Crops & Flowers**: Tuned in `model/crops.catalog.ts` via `FARM_TUNING`. Starter crops grow in 5–15 minutes; flower/standard rounds use 30-minute base seasons (`roundSeconds = 1800`, `seedCostRatio = 0.5`, `difficultyRatio = 0.5`). Multi-season crops regrow after harvest; single-season crops leave stubble to plow.
- **New Player Starter Pack**: 500 coins, 50 T3 vouchers, starter radish and flower seeds, 1 normal fertilizer, and 6 ordinary plots (expandable up to 18 plots with soil upgrades).
- **Animals, Workshops & Fishing**: Cows and cats unlock at level 2 (1-hour cow feed, 15-minute milk cycle). Workshops process milk, strawberries, or flowers into higher-value products using a single timed job (consumed atomically on collect). Fishing consumes bait, has a 5-minute cooldown, and tracks a 3-species collection.
- **Caps & Retention**: Stock is capped at 999 per product, total players at 50, and activity logs at 20 entries (older than 7 days pruned on entry/mutation). Visits are deduplicated for 5 minutes.
- **First-entry Summary**: Only the first entry into your own Farm in the current page shows visitors, interactions and theft. Core owns a counter keyed by account, game, room and target owner; plugins receive only `readonly entryCount: Readable<number>`. Leaving or signing out retains it; refreshing creates a new core. Visited farms never show entry/activity logs or acknowledge your activity cursor. Visitor UI hides plowing, expansion and other owner controls while preserving allowed help and stealing.
- **Lobby Presence**: Confirmed planting, watering, harvesting, care, fishing, processing, decorating and visits briefly show the matching avatar pose/bubble in the lobby garden. Default duration is8 seconds, publisher maximum10 seconds. Rejected actions and background sync do not publish an operation; expiry is local and writes no tick.

### T3 Time-Earned Vouchers

- Earned at **100 T3 Vouchers per hour** (36 s per voucher) from real observed active intervals emitted by the local `t3-link` plugin while Farm is mounted (including in a hidden tab), capped at **1,200 vouchers per UTC day**.
- Local activity is sampled every 30 s and persisted in batches every 120 s (or settled immediately on **Claim**). Idle gaps over 60 s break continuity; wall-clock time alone never grants vouchers. Exiting Farm discards unsaved intervals—click **Claim** before leaving.
- Vouchers buy Fast Fertilizer (20 vouchers, trims 15 min, unlimited per season), Instant Fertilizer (50 vouchers, matures current season), Spotted Guard Dog (220 vouchers), Dog Food, and voucher-based soil/land upgrades.

## 鋤大Dee Big Two (`big-two`)

**鋤大Dee Big Two** (`apps/client/src/plugins/games/big-two/`) is a standalone card plugin for 2 to 4 players. Players use Farm coins for buy-ins and settlement.

- **Players**: A table has 4 seats. The host can start a game when 2, 3, or 4 players sit at the table. Players who sit down during a game wait until that game ends.

- **Rules**: Each player receives 13 cards from a 52-card deck. With fewer than 4 players, the cards that are not dealt stay locked and nobody can see them. The holder of ♦3 starts game 1 and must include ♦3 in the first play. If no player holds ♦3, the previous winner or the first seated player starts with any play. Later games start with the previous winner. Cards rank 3 through A then 2, with suits ♦, ♣, ♥, ♠. Legal plays are single cards, pairs, triples, and five-card hands. Five-card hands rank straight, flush, full house, four of a kind, then straight flush. Straights use the ace-high order. A round ends when all the other players pass in a row. The table menu (gear button) shows every table rule.
- **Weak hand redeal (雙公無煙Dee)**: After each deal, every browser checks its own hand before play starts. A hand is weak if it has no A, no 2, and at most two J, Q, or K cards. Combinations do not count, so a weak hand with four of a kind also causes a redeal. If a hand is weak, the table shows its 13 cards to all viewers and deals again automatically. The new deal has the next game number and new card keys. No coins move. A table redeals at most 5 times in a row, then starts play. An animation shows the rule name, the player name, and the cards for 5 seconds. It does not block buttons, and it stops when a player plays a card. The table log keeps a record of each redeal.
- **Weak hands and older versions**: If a player at the table has not reloaded Gather, that version cannot check a hand. Games that start with ♦3 still check the hands of the updated players. Later games start without the check, so the table does not stop. The check returns when all players reload.
- **Scoring**: A winner scores 1 point per card left for 1–9 cards, 2 per card for 10–12 cards, and 4 per card for 13 cards. A 13-card loss costs 52 points. The winner takes all points from the other players.
- **Coins**: The host sets the point value from 1 to 10,000 coins when the room opens. The form has buttons for 1, 5, 10, 50, 100, 1,000, 5,000, and 10,000 coins. The point value cannot change later. Coin amounts show thousands separators, such as `520,000`. A buy-in costs 1 to 10 times the 52-point cover (`52 × pointValue` coins). Before each game, every player must hold at least the cover. At 10,000 coins per point, the smallest buy-in is 520,000 coins. Versions from before the 10,000 limit cannot read a table above 1,000 coins per point. Players with an older version must reload Gather. Coins move only between Farm balances and table stacks. Top-up, leave, and room end work only between games and when the table is not paused. If a room ends, each player collects only their own stack.
- **Drops and pauses**: If a seated player leaves the game area for 10 seconds, the game pauses for all players. Turn timers stop and keep the remaining time. The player can return within 120 seconds and resume the game. Three automatic moves in a row also pause the game. If the pause timeout expires, the current game cancels, the stacks return to their pre-game values, the room ends, and the players collect their stacks in the lobby.
- **Hidden cards**: Each browser locks and shuffles the deck with a commutative card lock. Players publish their keys at scoring. If a play or a ♦3 answer fails verification, the game is void and the table log names the offending seat.
- **Version 1 limits**: Last-card penalty, house fees, and daily loss limits are off. The seat badge and the Last Card pop are for information only.
- **Language**: The game text is in Hong Kong Cantonese (`zh-HK`). It uses Hong Kong Big Two terms: 單張, 一對, 三條, 蛇, 花, 俘虜, 四條, 同花順, 行頭, 話事, 頂大, 雙炒, 四炒, Pass, and Last Card. Code and these docs stay in English.
- **Table screen**: The table shows a green felt. Your seat is at the bottom. The next player in turn order is on the right for anticlockwise play and on the left for clockwise play. Spectators see seat 1 at the bottom. Each seat shows the name, the table stack, and the number of cards. A gold pointer and a ring around the avatar show the player to act and the turn time. The last play of each player in the current round stays next to that player. A PASS stamp shows a pass. When the round ends, these marks clear.
- **Hand controls**: Select a card to lift it. Select it again to put it down. You can select cards when it is not your turn, but you can play only on your turn. **Pass**, **Clear** (重選), **Hint** (提示), and **Play** (出牌) are above the hand. Each Hint press selects the next legal play. The badge below the hand names the selected combination. A five-card play shows a banner with its name for about 1 second. This animation does not run when the device requests reduced motion.
- **Last Card pop**: When a play leaves a player with one card, a pop shows in the center of the table for about 2 seconds. All players and spectators see the player name and a card back, never the card face. After a five-card play, the pop waits until the banner ends. If two players reach one card quickly, the newest pop replaces the first. If you open the table again while a player has one card, the newest pop shows one more time. The pop does not block buttons. With reduced motion, the pop shows without movement.
- **Table menu**: The gear button opens the Rules and History panels. Press `Escape` or **Close** to close the menu. **Start game**, **End room**, **Top up**, and **Leave and cash out** show in the center of the table between games.

## Update History

The `auto-update` plugin owns versioned Feature/Fix release notes. Each release opens automatically once per account; showing it records a seen receipt immediately. Closing, refreshing or signing in again does not reopen it. A bounded `{releaseId, revision}` receipt synchronizes to private `userState`, preserving chat cursors. Old tabs cannot replace a newer receipt. Browser cache provides startup fallback; Settings can reopen history at any time. Independent `/version.json` polling offers a manual Reload button without interrupting active games.

## Known Scope & Limitations

- Outfits are complete presets or fixed 256×320 action sheets (no layered clothing or arbitrary animation formats).
- Arena combat is peer-client simulated with presence-bounded HP rather than an authoritative anti-cheat server.
- Activity log retention is enforced lazily on entry/mutation.
- Single-session login was studied only; the existing multi-session authentication policy is unchanged. A cooperative new-login-takes-over gate is materially simpler than enforcing session-bound credentials in both Firestore and RTDB. The latter requires trusted token/session issuance and rules, not just hiding an old browser.

## Verification Commands

Run local checks from the repository root. GitHub Actions runs emulator and E2E checks on app PRs.

```powershell
pnpm verify:pr
pnpm --filter @t3-gather/client exec node scripts/verify-avatar-actions.mjs
```

- `pnpm test:emulator` exercises Firestore/RTDB security rules, asset quotas, Personal Base ownership/economics, and Farm production transactions (including 50-player room checks).
- `pnpm test:e2e` runs the fresh-emulator Playwright suite under `apps/client/e2e/` covering auth, 8-player office sync, arena combat, custom artwork, Personal Base persistence, Farm production/responsive scaling, unified chat, display modes, and update notes.
- Agents must run local E2E only when the user explicitly requests it for this task.
- After deployment, compare `/version.json` with the release commit. For an explicit local request, run `E2E_RELEASE_SHA=<sha> pnpm test:e2e:cloud`.
- The current requirement map and verification bounds are in [Game systems verification](game-systems-verification.md).
