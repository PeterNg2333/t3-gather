# QQ Farm (`qq-farm`) Game Plugin Plan

## 1. Overview & Isolation Boundaries

`qq-farm` is a zero-core-edit drop-in `layout: 'scene'` game plugin for `t3-gather`, located strictly under:

- `apps/client/src/plugins/games/qq-farm/` (production source & WebP visual assets)
- `apps/client/tests/plugins/games/qq-farm/` (Vitest unit tests)

Core client layers (`kernel/`, `engine/`, `ui/`, `main.tsx`) require zero Farm-specific modifications. Farm-specific write validation lives in `apps/firestore/firestore.rules.tmpl`. The plugin imports only `@/kernel/sdk.ts`, `@/engine/kit.ts`, `@/shared/*`, `phaser`, `react`, `zod/mini`, `clsx`, `lucide-react`, and local plugin files.

## 2. Firestore `GameRoom<TState>` & Concurrency Architecture

### Single Shared Team Room (`defaultRoomId: 'team-farm'`)

`GameRuntimeContext.openRoom<TState>(roomId)` provides single-document optimistic-concurrency transactions (`revision + 1`) backed by `gameRooms/qq-farm__{roomId}`.

| Approach                                  | Cross-Player Atomicity (Steal / Dog Bite / Help Rewards)                                                                                                    | Storage Budget (30 Teammates)                                        | Verdict      |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- | ------------ |
| **Single Shared Team Room (`team-farm`)** | Single atomic `transact((state, turn) => nextState)` — coins, vouchers, crops, penalties, and both activity logs update together with zero partial failures | ~5.5 KB/player × 30 ≈ **165 KB** (well within Firestore's 1 MiB cap) | **Selected** |
| Per-Player Rooms (`farm-{uid}`)           | Requires two independent room transactions; network drop or retry can desync stolen loot or dog-bite coins                                                  | ~5.5 KB/doc                                                          | Rejected     |

### Determinism Under Transaction Retries

All state transitions in `actions/farm.service.ts` are pure functions `(current, action, turn) => nextState`:

- Timestamps come exclusively from `turn.now`.
- Natural field hazards (dryness, weeds, pests) are derived deterministically from `(plotId, plantedAt, cropId, season)` and cleared timestamps, requiring no background server cron.
- Guard dog catch rolls use a deterministic FNV-1a hash of `(ownerId, visitorUid, plotId, plantedAt, season, turn.now)` — never `Math.random()`.
- T3 work time accrual uses explicit observed intervals, bounded by `turn.now` and `maxHeartbeatDeltaMs = 5 min`, with a persisted high-water mark to prevent overlapping browser tabs from counting the same time twice.
- State schema is validated with `zod/mini` (`schemaVersion: 1`) and `roomId` is sanitized to `^[A-Za-z0-9-]{1,64}$`.

### Firestore write validation

Farm remains a trusted-teammate game on Firebase Spark, without Cloud Functions. Each reducer result includes `lastAction` with `type`, `ownerId`, `plotIndex`, and the relevant crop or product ID so Rules can restrict changed players and the single affected plot. Rules check initial balances, player identity, bounded nonnegative wallet and changed inventory counters, the 1,200-voucher daily cap, monotonic activity accounting, dog expiry, fertilizer consumption, crop maturity, and the field scope of social interactions. Wallet and crop inventory counters have a broad one-billion numeric limit. Validation focuses on changed fields to stay within Firestore's 1,000-expression limit; it is not a full server-side schema or game engine, does not reproduce every price/yield/random outcome, and does not attest local T3 activity. Missing crop counters in older saves are initialized to zero only for the acting player.

Emulator tests backdate crop fixtures to exercise mature harvesting. Advancing only the browser clock cannot bypass the server-side maturity check.

Existing room data can be read without `lastAction`; new writes require it. Release updated Hosting and Firestore Rules together and require old clients to reload. No data reset or billing-plan upgrade is required.

## 3. Thirty-Minute Farming Rounds

Farm balance is authored for Gather. These tables are not a verified QQ Farm dataset or an open-source balance standard. `BASE_CROP_SPECS`, `BASE_SOIL_SPECS` and `BASE_LAND_EXPANSION_SPECS` hold the underlying game settings; `FARM_TUNING` derives effective values.

- `roundSeconds = 1800`: every crop takes 30 minutes to mature on ordinary soil. Each additional season also takes 30 minutes. Water, fertilizer and upgraded soil can shorten a round.
- `seedCostRatio = 0.5`: seed prices are half the base catalog prices, rounded to whole coins.
- `difficultyRatio = 0.5`: scales unlock levels, land/soil costs and XP requirements independently of the round duration.
- XP required for the next level is `(200 + 30 * (level - 1)) * difficultyRatio`: at the default setting, 100 XP for level 1, then 15 more XP per level.
- Normal fertilizer trims 5 minutes; fast fertilizer trims 15 minutes. Instant fertilizer still completes the current season.

### 3.1 Flowers and Starter Inventory

| Flower      | Unlock level | Seed price | Soil     |
| ----------- | ------------ | ---------- | -------- |
| Daisy       | 1            | 30         | Ordinary |
| Tulip       | 1            | 40         | Ordinary |
| Cosmos      | 1            | 70         | Ordinary |
| Marigold    | 2            | 100        | Ordinary |
| Sunflower   | 2            | 120        | Ordinary |
| Lavender    | 3            | 60         | Ordinary |
| Golden Rose | 4            | 240        | Ordinary |

New players receive 500 coins, 50 T3 vouchers, four radish seeds, two each of cosmos/daisy/tulip seeds, one normal fertilizer and six ordinary plots. Older saves retain their wallets, inventories and planted crops; missing crop inventory keys initialize to zero. Existing planted crops use the new shorter duration and may be ready immediately after updating.

The progression test plays four complete six-plot rounds using the production transaction reducers, sells each harvest and verifies at least one level gained per round through level five, without fertilizer, vouchers or visitor XP. This is a deterministic progression check, not a guarantee for every crop selection or number of planted plots.

### 3.2 Growth and Rewards

Growth uses `runtime.now()` and moves through seed, sprout, growing and mature stages. Multi-season crops regrow after harvest without another seed purchase. Single-season crops leave stubble to plow.

Planting grants 2 XP, plowing stubble 3 XP, and owner care 2 XP. Helping a teammate grants 2 XP and one coin, with at most 150 rewarded helps per UTC day. Level-up coin rewards remain `newLevel * 100`.

### 3.3 Expansion, Soil and Social Play

The existing 18-plot expansion table, soil bonuses, guard dogs, stealing reserves and social care rules remain in place. New flowers do not require upgraded soil. Land and soil can be bought with coins at their unlock level, or with vouchers under the existing rules.

## 4. T3 Time-Earned Premium Currency (T3 Vouchers)

Real-money top-ups are replaced by **T3 Vouchers (`vouchers`)** earned from active time spent in T3:

- **Accrual Rate**: `100` T3 Vouchers per hour (`36 s` per voucher), stored deterministically per player in `t3Time: { lastHeartbeatAt, accruedMs, dailyEarned, dailyDayKey }`.
- **Activity Source**: while QQ Farm is mounted, `scene/farm-session.service.ts` listens for the kernel's `t3:activity` event from the local T3 link. Two consecutive active samples create an observed interval. Browser-tab visibility does not gate this signal, so working in native T3 can earn vouchers while the farm tab is hidden.
- **Anti-Abuse Guardrails**:
  - Local activity is sampled every 30 seconds. Farm automatically writes a batch every 120 seconds, using `t3-heartbeat` with an `intervals` list of `{ activeSince, observedAt }` pairs. Idle gaps stay separate. Only the union after the persisted `lastHeartbeatAt` and within the most recent five minutes is credited.
  - Inactive samples, stale samples, and gaps over `60 seconds` break continuity. Reopening the game cannot award time retroactively.
  - `claim-t3-vouchers` also settles unsaved observations in the same transaction. The reward display uses persisted activity progress; wall-clock time alone never awards vouchers.
  - Daily cap of `1,200` vouchers per UTC day (12 h/day).
- **MVP Limit**: activity is collected only while the QQ Farm game is mounted. Exiting QQ Farm stops collection and discards the pending batch; use Claim before leaving to settle it. Failed writes retry on the next batch and retain only the most recent five minutes. Time spent in T3 while the game is closed is not credited later.
- **Voucher / Premium Shop Items**:
  - **Normal Fertilizer** (`150` coins): trims `5 minutes` (once per season).
  - **Fast Fertilizer** (`20` T3 Vouchers): trims `15 minutes`, **unlimited uses per season**.
  - **Instant Fertilizer** (`50` T3 Vouchers): **instantly matures** the current season.
  - **Spotted Guard Dog** (`220` T3 Vouchers), **Dog Food** (`200` coins or `15` Vouchers), and Voucher-based Soil Upgrades & Land Expansions.

## 5. Visual Resources & Architecture

- **Assets**: 2.5D sunlit isometric WebP graphics under `apps/client/src/plugins/games/qq-farm/assets/`, validated via `validateManifest` and loaded via `AssetLoader` (`namespace: 'game:qq-farm'`). Daisy, tulip and lavender each include four growth/harvest sprites; see [flower artwork and generation prompt](../../apps/client/src/plugins/games/qq-farm/assets/flower-art.md).
- **Phaser Scene (`scene/FarmScene.ts`)**: Mounted via `mountPhaser()`. Its field view renders the background, 6×3 isometric soil plots, crop stages, season badges, hazard overlays, Shiba & Spotted Guard Dog kennels, tooltips, and animations. `FarmSession` owns shared-room transactions and disposes room, channel, and T3-activity subscriptions on exit.
- **Lazy React Overlay (`overlay/FarmOverlay.tsx`)**: Communicates via typed `EventBusContract<FarmChannel>` for the dual-currency HUD, verified T3 work reward progress, classic tool dock, Coin & Voucher Market, Barn, Friends/Log, and Land/Soil panels. Plots have directly aligned keyboard-accessible controls. Contextual seed, tool, land, dog and reward dialogs keep the field clear; English is the default, with a persisted Traditional Chinese option. The Gather dock collapses to a bottom-right dropup while playing. See [art provenance and prompts](../../apps/client/src/plugins/games/qq-farm/assets/farm-art.md).
