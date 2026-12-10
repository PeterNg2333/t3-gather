# Firestore, RTDB, and Free-Tier Limits Cheat Sheet

## How Plugins Access Persistence

Plugins NEVER import `firebase/*`. Use the kernel SDK (`@/kernel/sdk.ts`) instead:

- **Game plugins** receive `GameRuntimeContext` with `openRoom<TState>(roomId)` and `now()`.
- `room.transact((current, turn) => nextState)` runs an atomic Firestore transaction with optimistic concurrency (`revision + 1`).
- `room.subscribe(listener)` receives validated state snapshots and returns a `Dispose` function. Always call `dispose()` on unmount or exit.

### Partitioned Rooms (`sync.room`)

- Declare `sync: { archetype, room }` in `defineGame()`. The runtime then gives the game `runtime.room`. A game without `sync.room` has no `room` handle.
- The board document is `gameRooms/{gameId}__{roomId}`. Each part document is `gameRooms/{gameId}__{roomId}/parts/{partKey}`.
- Create each `PartKey` with `toPartKey()`. A key has 1 to 128 characters from `A-Z`, `a-z`, `0-9`, `_`, and `-`.
- `room.transact(keys, change)` reads the board and at most **4** parts in one transaction. It writes only the documents that changed.
- `change` can return parts only for keys in `keys`. The kernel rejects other keys.
- Each part has at most **64** top-level fields and **65,536** JSON characters.
- If `partWriters` is `'owner-only'`, a player can write only the part whose key is their own UID.
- If `legacy` is set, the kernel copies a missing part from the legacy room. The kernel never writes the legacy room. Use a new `roomId` for the partitioned room.
- Use `watchPart()` only for the parts that the player looks at or acts on.

### Deprecated `runtime.data`

`runtime.data` is deprecated for game plugins. ESLint shows a `no-restricted-properties` warning in `apps/client/src/plugins/games/**`. New games use `runtime.room`. Personal Base still uses the old handle until it migrates. The kernel keeps the handle until every game migrates.

## Sync Tiers and Archetypes

Before you add a listener, a room, or an RTDB path, read [docs/sync-architecture.md](../../../../docs/sync-architecture.md). Select a game archetype. Give each fact one writer. Keep display-only data out of Firebase.

## Deterministic Reducer Rules

Firestore transactions automatically retry on contention. Every game reducer MUST be pure and deterministic:

1. **Use `turn.now` for timestamps.** Never call `Date.now()` inside a reducer.
2. **Never use `Math.random()`.** Derive pseudo-random outcomes from a deterministic hash of state inputs and `turn.now` (as `qq-farm` does with FNV-1a).
3. **Never mutate `current` in place.** Return a new state object.
4. **Always default missing fields.** Production players have live saves created by older versions. When adding a new crop, item, or counter, initialize missing keys lazily for the acting player.

## Hard Quota & Budget Ceilings (Firebase Spark Free Tier)

| Resource                  | Limit                              | Design Rule                                                                                                                                 |
| ------------------------- | ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Firestore single document | **1 MiB**                          | Keep shared rooms compact (`qq-farm__team-farm` caps at 50 players, 20 log entries, 999 stock per product).                                 |
| RTDB bandwidth            | **10 GB / month**                  | `/pos/{uid}` writes at most 5 Hz while moving (0 bytes idle) and pauses when `document.hidden` or in-game. Never add frequent RTDB polling. |
| Account image assets      | **8 slots × 32,768 chars**         | Store rasterized PNG data URLs only in `assetLibraries/{uid}` (never inline raw uploads in `members/*` or `gameRooms/*`).                   |
| Shared scene overrides    | **64 active per skin**             | Disabled overrides must not consume the active query budget.                                                                                |
| Farm T3 vouchers          | **1,200 / UTC day**                | Accrue only from real observed `t3:activity` intervals, never wall-clock idle time.                                                         |
| Personal Base             | **12x8 grid, 24 items, 500 coins** | Only the owner can edit; visitors can only read.                                                                                            |

## Security Rules & Schema Changes

- `apps/firestore/**` is a **Tier 3 protected path**.
- Generic `gameRooms/{gameId}__{roomId}` documents work out of the box if your new game plugin validates its own schema with `zod/mini` and uses `openRoom()`.
- If a feature requires custom Firestore/RTDB security rules, stop and ask a technical maintainer to review and update `apps/firestore/firestore.rules.tmpl` and `apps/firestore/tests/security.emulator.mjs`.
