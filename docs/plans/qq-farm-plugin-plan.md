# QQ Farm (`qq-farm`) Game Plugin Plan

## 1. Overview & Isolation Boundaries

`qq-farm` is a zero-core-edit drop-in `layout: 'scene'` game plugin for `t3-gather`, located strictly under:

- `apps/client/src/plugins/games/qq-farm/` (production source & WebP visual assets)
- `apps/client/tests/plugins/games/qq-farm/` (Vitest unit tests)

Core platform layers (`kernel/`, `engine/`, `ui/`, `main.tsx`, `apps/firestore/`) require zero modifications. The plugin imports only `@/kernel/sdk.ts`, `@/engine/kit.ts`, `@/shared/*`, `phaser`, `react`, `zod/mini`, `clsx`, `lucide-react`, and local plugin files.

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

## 3. Classic QQ Farm Mechanics & Single-Knob `FARM_TUNING`

Authentic `1.0×` classic QQ Farm base tables (`CLASSIC_CROP_SPECS`, `CLASSIC_SOIL_SPECS`, `CLASSIC_LAND_EXPANSION_SPECS`, `CLASSIC_XP_PER_LEVEL = 200`, `CLASSIC_FERTILIZER_SECONDS`) are preserved intact in `constants.ts` and `catalog.ts`. Active game values are derived dynamically from `FARM_TUNING` at the top of `constants.ts`:

```ts
const FARM_TUNING = {
  difficultyRatio: 0.5, // 1.0 = full classic, 0.5 = cut in half (default), 0.1 = fast team mode, 0.01 = demo
  vouchersPerT3Hour: 100,
  dailyVoucherCap: 1200,
} as const
```

Scaling helpers:

- `scaleTime(classicSeconds, ratio)` → `Math.max(10, Math.round(classicSeconds * ratio))`
- `scaleLevel(classicLevel, ratio)` → `Math.max(1, Math.ceil(classicLevel * ratio))`
- `scaleCost(classicCost, ratio)` → `Math.max(1, Math.round(classicCost * ratio))`
- `xpForNextLevel(level, ratio)` → `Math.max(10, Math.round(level * CLASSIC_XP_PER_LEVEL * ratio))`

`seedCost`, `baseYield`, `sellPrice`, `harvestXp`, and fixed action XP (`+3` plow, `+2` plant, `+2 XP / +1 coin` teammate help) stay at authentic classic ratios so the profit/economy curve remains balanced at any `difficultyRatio`. The tables below show effective values at the default `difficultyRatio = 0.5`.

### 3.1 Crop Catalog & Multi-Season Growth

Growth is driven deterministically by `runtime.now()`, advancing through 4 visual stages (`seed` → `sprout` → `growing` → `mature`) plus post-harvest `withered` stubble (`+3 XP` to plow). Multi-season crops (Strawberry, Watermelon) automatically enter Season 2 regrowth (`reMatureSeconds`) when Season 1 is harvested without re-buying seeds or plowing.

| Crop           | Unlock Lv | Min Soil | Seasons | First / Regrow Time   | Seed Cost | Base Yield/Season | Sell Price | Harvest XP/Season |
| -------------- | --------- | -------- | ------- | --------------------- | --------- | ----------------- | ---------- | ----------------- |
| White Radish   | 1         | Ordinary | 1       | 5 h                   | 125       | 15                | 17         | 15                |
| Carrot         | 1         | Ordinary | 1       | 6.5 h                 | 163       | 18                | 21         | 18                |
| Sweet Corn     | 2         | Ordinary | 1       | 7 h                   | 175       | 19                | 23         | 19                |
| Strawberry     | 5         | Ordinary | 2       | 12 h / 5.5 h (17.5 h) | 605       | 12                | 27         | 20                |
| Sunflower      | 6         | Ordinary | 1       | 8 h                   | 240       | 20                | 26         | 22                |
| Watermelon     | 6         | Red      | 2       | 14 h / 6.5 h (20.5 h) | 708       | 14                | 29         | 23                |
| Golden Pumpkin | 8         | Red      | 1       | 11 h                  | 325       | 25                | 30         | 27                |
| Golden Rose    | 10        | Black    | 1       | 13.5 h                | 480       | 23                | 36         | 32                |

### 3.2 Starting Wallet, Fixed XP & Level Formula

- **Starting Wallet**: `500` coins, `50` T3 Vouchers, `4` White Radish seeds, `1` Normal Fertilizer, `6` unlocked Ordinary plots (`plot-0`..`plot-5`).
- **Fixed Action XP**:
  - Plowing withered stubble: `+3 XP`
  - Planting a seed: `+2 XP`
  - Owner field care (water/weed/spray): `+2 XP`
  - Visiting teammate help (water/weed/spray): `+2 XP` & `+1 coin` (capped at **150 rewarded helps per UTC day**)
- **Level-Up Threshold**: `xpForNextLevel(level) = level * 100` (classic `level * 200` cut in half). Leveling up awards `level * 100` bonus coins.

### 3.3 Land Expansion & Soil Tiers (Coins or T3 Vouchers)

- **18 total plots** in a 6×3 isometric grid (6 initial + 12 expandable plots `plot-6`..`plot-17`, Lv 2→13, `1,500`–`45,000` coins OR `60`–`600` T3 Vouchers without level lock).
- **4 Soil Tiers** (upgradable per unlocked empty plot via Coins at unlock level, or immediately via T3 Vouchers):
  - **Ordinary**: `1.0×` yield, `1.0×` time, `+0%` XP
  - **Red Soil** (Lv 10 / `5,000` coins or `120` vouchers): `+10%` yield, `-10%` growth time, `+5%` XP
  - **Black Soil** (Lv 16 / `15,000` coins or `260` vouchers): `+100%` yield (classic double yield), `-20%` growth time, `+10%` XP
  - **Gold Soil** (Lv 22 / `35,000` coins or `480` vouchers): `+120%` yield, `-25%` growth time, `+20%` XP

### 3.4 Field Care, Social Sabotage, Stealing & Guard Dogs

- **Hazards**: Growing plots can become **Dry** (`-10%` yield if unwatered; watering trims 5% growth time), sprout **Weeds** (up to 3; `-5%` yield each), or attract **Pests** (up to 3; `-8%` yield each). Total hazard penalty is capped at 50% of base yield.
- **Sabotage**: Visiting teammates can plant weeds or release bugs on growing plots (max 3 per hazard, once per visitor per season).
- **Stealing**: Visitors may steal `1` crop per mature plot (once per visitor per season). Owner reserve protects at least `max(2, ceil(maxYield * 0.55))`.
- **Guard Dogs**:
  - **Farm Shiba**: `40%` catch rate (Lv 2 & `1,200` coins, or `80` T3 Vouchers).
  - **Spotted Guard Dog**: `50%` classic max catch rate (`220` T3 Vouchers).
  - **Guard Dog Food**: `200` coins or `15` T3 Vouchers — activates guarding for **12 hours** (stackable up to `72` h). Caught thieves drop up to `25` coins to the farm owner.

## 4. T3 Time-Earned Premium Currency (T3 Vouchers)

Real-money top-ups are replaced by **T3 Vouchers (`vouchers`)** earned from active time spent in T3:

- **Accrual Rate**: `100` T3 Vouchers per hour (`36 s` per voucher), stored deterministically per player in `t3Time: { lastHeartbeatAt, accruedMs, dailyEarned, dailyDayKey }`.
- **Activity Source**: while QQ Farm is mounted, `scene/farm-session.service.ts` listens for the kernel's `t3:activity` event from the local T3 link. Two consecutive active samples create an observed interval. Browser-tab visibility does not gate this signal, so working in native T3 can earn vouchers while the farm tab is hidden.
- **Anti-Abuse Guardrails**:
  - `t3-heartbeat` carries `{ activeSince, observedAt }`; only the part after the persisted `lastHeartbeatAt` is credited, capped at `5 minutes` (`300_000 ms`).
  - Inactive samples, stale samples, and gaps over `60 seconds` break continuity. Reopening the game cannot award time retroactively.
  - `claim-t3-vouchers` and the reward display use only recorded activity progress; wall-clock time alone never awards vouchers.
  - Daily cap of `1,200` vouchers per UTC day (12 h/day).
- **MVP Limit**: activity is collected only while the QQ Farm game is mounted. Exiting QQ Farm stops collection; time spent in T3 while the game is closed is not credited later.
- **Voucher / Premium Shop Items**:
  - **Normal Fertilizer** (`150` coins): trims `1 hour` (once per season).
  - **Fast Fertilizer** (`20` T3 Vouchers): trims `2.5 hours`, **unlimited uses per season**.
  - **Instant Fertilizer** (`50` T3 Vouchers): **instantly matures** the current season.
  - **Spotted Guard Dog** (`220` T3 Vouchers), **Dog Food** (`200` coins or `15` Vouchers), and Voucher-based Soil Upgrades & Land Expansions.

## 5. Visual Resources & Architecture

- **Assets**: 59 original 2.5D sunlit isometric WebP graphics under `apps/client/src/plugins/games/qq-farm/assets/`, validated via `validateManifest` and loaded via `AssetLoader` (`namespace: 'game:qq-farm'`).
- **Phaser Scene (`scene/FarmScene.ts`)**: Mounted via `mountPhaser()`. Its field view renders the background, 6×3 isometric soil plots, crop stages, season badges, hazard overlays, Shiba & Spotted Guard Dog kennels, tooltips, and animations. `FarmSession` owns shared-room transactions and disposes room, channel, and T3-activity subscriptions on exit.
- **Lazy React Overlay (`overlay/FarmOverlay.tsx`)**: Communicates via typed `EventBusContract<FarmChannel>` for the dual-currency HUD, verified T3 work reward progress, classic tool dock, Coin & Voucher Market, Barn, Friends/Log, and Land/Soil panels. Plots have directly aligned keyboard-accessible controls. Contextual seed, tool, land, dog and reward dialogs keep the field clear; English is the default, with a persisted Traditional Chinese option. The Gather dock collapses to a bottom-right dropup while playing. See [art provenance and prompts](../../apps/client/src/plugins/games/qq-farm/assets/farm-art.md).
