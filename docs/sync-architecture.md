# Sync Architecture and Game Archetypes

This document defines how every plugin and game reads, writes, caches, and displays shared data. Use it before you design a new game or change a sync path.

> **Status:** This contract is the target design. The table in [Section 9](#9-implementation-status) shows which parts exist today. If a part has the status `Planned`, do not depend on it yet.

## 1. Goals

1. Send only game truth over Firebase. Keep display data and immutable content on the device.
2. Give every game one documented pattern. Let each game select only the parts it needs.
3. Keep detection (game rules) apart from the viewer (rendering).
4. Stay inside the Firebase Spark free tier with zero Cloud Functions.

## 2. Sync Tiers

Each piece of state belongs to exactly one tier. A game declares the tiers it uses in its `sync` manifest.

| Tier      | Storage                                  | Example                        | Rule                                                                   |
| --------- | ---------------------------------------- | ------------------------------ | ---------------------------------------------------------------------- |
| `durable` | Cloud Firestore                          | Farm plots, token balances     | Game truth. Change it only in a transaction.                           |
| `live`    | Realtime Database                        | Lobby positions, short effects | Ephemeral. Each user writes only their own node. Disconnect clears it. |
| `peer`    | WebRTC DataChannel, RTDB relay as backup | Arena input frames             | Exists only during one session. One host decides outcomes.             |
| `content` | Device cache (IndexedDB)                 | Appearance images, skill specs | Immutable. The key contains the version and the SHA-256 hash.          |
| `local`   | `localStorage`                           | Display preferences            | Never leaves the device.                                               |

If a value can change, it is not `content`. If a value must survive a reload for other players, it is not `live` or `peer`.

Firestore retains a persistent cache across reloads. `DataPort` subscriptions deliver only snapshots that the server confirms and that contain no pending writes. They wait for confirmation after a reload or connection loss. This prevents old cached data from changing account state or triggering game actions. Immutable content can load directly from the device cache.

## 3. Game Archetypes

Select the archetype that matches your game. The archetype tells you which tiers to declare.

| Archetype           | Example             | `durable`                      | `live`             | `peer` | Interest source      |
| ------------------- | ------------------- | ------------------------------ | ------------------ | ------ | -------------------- |
| `turn-based`        | Card or board table | One room board, no parts       | No                 | No     | The open table       |
| `persistent-social` | Farm (`qq-farm`)    | Board plus one part per player | Optional activity  | No     | The farm you look at |
| `personal-space`    | Personal Base       | One part per owner             | No                 | No     | The owner you visit  |
| `realtime-action`   | Water Balloon Arena | Lobby board and match results  | Optional           | Yes    | The match you joined |
| `spatial-world`     | Lobby               | Shared scene objects           | Positions, effects | No     | The camera rectangle |

If your game does not match an archetype, ask a maintainer before you add a new tier combination.

## 4. Detection and Viewer

Every game splits its code into three layers.

| Layer     | Owns                                                      | Must not                          |
| --------- | --------------------------------------------------------- | --------------------------------- |
| Sync      | Kernel feeds, rooms, channels, and caches                 | Contain game rules                |
| Detection | Pure rules in `model/`: hits, steals, collisions, rewards | Import Phaser, React, or Firebase |
| Viewer    | Phaser scenes and React overlays                          | Write game truth                  |

Apply these rules:

1. **One writer per fact.** The owner writes their part or live node. The host writes peer-session outcomes. Other clients only read.
2. **Detection uses every known entity.** Detection is cheap, so it does not filter by the camera.
3. **The viewer uses only entities inside the interest rectangle.** It loads art when an entity enters and releases art when it leaves.
4. **The viewer never blocks detection.** If art is still loading, show a placeholder.

## 5. Kernel Contracts

Plugins get these contracts through `@/kernel/sdk.ts`. Games get the room, channel, and session handles only for the tiers they declare.

### 5.1 Branded Identifiers

```ts
type Brand<TValue, TName extends string> = TValue & { readonly __brand: TName }

type PartKey = Brand<string, 'PartKey'>
type TokenId = Brand<string, 'TokenId'>
type ContentKey = Brand<string, 'ContentKey'>
```

The kernel creates each brand only after validation at the boundary.

### 5.2 Game Sync Manifest

```ts
type GameArchetype =
  'turn-based' | 'persistent-social' | 'personal-space' | 'realtime-action' | 'spatial-world'

interface SyncManifest<TBoard = unknown, TPart = unknown> {
  archetype: GameArchetype
  room?: RoomSpec<TBoard, TPart>
  live?: readonly LiveChannelSpec<unknown>[]
  peer?: PeerRequirement
  issues?: readonly TokenSpec[]
  uses?: readonly TokenId[]
}
```

A game adds `sync` to `defineGame()`. The runtime context then exposes `room`, `live`, `peer`, and `tokens` only when the manifest declares them. The raw `runtime.data` handle is deprecated. The kernel removes it after every game migrates.

### 5.3 Partitioned Room (`durable`)

A partitioned room has one small board document and one part document per key. The key is usually a user ID.

- Board path: `gameRooms/{gameId}__{roomId}`
- Part path: `gameRooms/{gameId}__{roomId}/parts/{partKey}`

```ts
interface Turn {
  player: User
  now: number
}

interface RoomSpec<TBoard, TPart> {
  schemaVersion: number
  board: z.ZodMiniType<TBoard>
  part: z.ZodMiniType<TPart>
  emptyBoard(): TBoard
  maxParts: number
  partWriters: 'owner-only' | 'any-member'
  legacy?: LegacySource<TPart>
}

interface LegacySource<TPart> {
  roomId: string
  readPart(legacyState: unknown, key: PartKey): TPart | null
}

interface RoomView<TBoard, TPart> {
  board: TBoard
  part(key: PartKey): TPart | null
  balance(owner: Uid, token: TokenId): number
}

interface RoomPatch<TBoard, TPart> {
  board?: TBoard
  parts?: ReadonlyMap<PartKey, TPart>
  tokens?: readonly TokenChange[]
}

interface PartitionedRoom<TBoard, TPart> {
  watchBoard(receive: (board: TBoard) => void, fail: FailHandler, interest?: Interest): Dispose
  watchPart(
    key: PartKey,
    receive: (part: TPart | null) => void,
    fail: FailHandler,
    interest?: Interest,
  ): Dispose
  transact(
    keys: readonly PartKey[],
    change: (view: RoomView<TBoard, TPart>, turn: Turn) => RoomPatch<TBoard, TPart>,
  ): Promise<void>
}
```

Rules for the room:

1. `transact` reads the board and each listed part in one Firestore transaction. It writes only the documents that changed.
2. `change` must return parts only for keys in `keys`. The kernel rejects other keys.
3. Each document has its own `revision + 1` check. Retries follow the current `GameRoom` retry rule.
4. If a part does not exist and `legacy` is set, the kernel reads the legacy room once. It copies the value into the new part. The kernel never writes the legacy room.
5. The current `GameRoom<TState>` stays valid. It is a partitioned room with a board and no parts.

### 5.4 Feed Registry

The kernel owns every live listener. Plugins ask for data with an interest level.

```ts
type Interest = 'focus' | 'detect' | 'view'

interface FeedGate {
  area?: 'lobby' | 'game'
}

interface FeedKey<TValue> {
  id: string
  gate?: FeedGate
  open(receive: (value: TValue) => void, fail: FailHandler): Dispose
}

interface FeedRegistry {
  watch<TValue>(
    key: FeedKey<TValue>,
    interest: Interest,
    receive: (value: TValue) => void,
    fail: FailHandler,
  ): Dispose
}
```

| Interest | Use for                                          | Hidden tab          | Outside its area |
| -------- | ------------------------------------------------ | ------------------- | ---------------- |
| `focus`  | Your own data: member doc, own part, own tokens  | Stays attached      | Stays attached   |
| `detect` | Data that rules need: positions, target part     | Detaches after 60 s | Detaches         |
| `view`   | Display-only data: other players' art and boards | Detaches after 60 s | Detaches         |

The registry shares one Firebase listener for each `id`. It keeps the highest interest of all watchers. It reports listener counts to `pnpm measure:budget`.

### 5.5 Interest Tracker (engine)

`engine/kit.ts` exports one tracker for all scenes.

```ts
interface Rect {
  x: number
  y: number
  width: number
  height: number
}

interface InterestMargins {
  enter: number
  leave: number
}

interface InterestChange<TId> {
  inView: ReadonlySet<TId>
  entered: readonly TId[]
  left: readonly TId[]
}

declare class InterestTracker<TId> {
  constructor(margins: InterestMargins)
  update(view: Rect, points: Iterable<readonly [TId, Point]>): InterestChange<TId>
}
```

`leave` must be larger than `enter`. The gap stops load and release loops at the edge. A partition game uses the same idea without a rectangle: the open part is the interest.

### 5.6 Content Store (`content`)

```ts
type ContentPriority = 'self' | 'visible' | 'gallery'

interface ContentKind<TValue> {
  name: string
  maxBytes: number
  encode(value: TValue): Blob
  decode(blob: Blob): Promise<TValue | null>
}

interface ContentStore {
  load<TValue>(
    key: ContentKey,
    kind: ContentKind<TValue>,
    fetch: () => Promise<TValue | null>,
    priority: ContentPriority,
  ): Promise<TValue | null>
  usageBytes(): Promise<number | null>
  clear(): Promise<void>
}
```

The store keeps a memory cache and an IndexedDB cache with a 64 MiB LRU limit. The cache is on by default. A key must contain an immutable version and a SHA-256 hash. The store never revalidates a key.

### 5.7 Tokens

A token is a counted asset that one game issues. A token is not general money. One game can issue many tokens. Other games can read and spend a token only if their manifest lists it in `uses`.

```ts
interface TokenSpec {
  id: TokenId
  issuer: string
  label: string
  max: number
}

interface TokenChange {
  owner: Uid
  token: TokenId
  delta: number
  reason: string
}

interface TokenPort {
  watch(token: TokenId, receive: (balance: number) => void, fail: FailHandler): Dispose
}
```

A game changes balances only through `RoomPatch.tokens` inside `transact`. The kernel rejects a balance below zero or above `max`.

### 5.8 Live Channels (`live`)

```ts
interface LiveChannelSpec<TValue> {
  id: string
  schema: z.ZodMiniType<TValue>
  maxChars: number
  minIntervalMs: number
  scope: 'room' | 'global'
}

interface LiveChannel<TValue> {
  publish(value: TValue): boolean
  watch(receive: (uid: Uid, value: TValue | null) => void, interest: Interest): Dispose
}
```

- Path: `/live/{gameId}/{roomId}/{channelId}/{uid}` with the value `{ p: string, t: number }`.
- The RTDB rule checks only four things: the writer owns the node, `p` is a string up to 1,024 characters, `t` is the server time, and at least 100 ms passed since the last write.
- The client checks the meaning. It parses `p` with the channel `schema` and drops invalid values.
- The lobby keeps its current paths (`/pos`, `/fx`, `/skillFx`, `/aifx`, `/interactions`).

### 5.9 Peer Sessions (`peer`)

```ts
interface PeerRequirement {
  topology: 'star'
  maxPeers: number
}

interface PeerSession {
  readonly role: 'host' | 'guest'
  send(to: Uid, packet: string): void
  broadcast(packet: string, final: boolean): void
  watch(receive: (from: Uid, packet: unknown) => void): Dispose
  close(): Promise<void>
}
```

- The kernel owns ICE configuration. A game never lists STUN or TURN servers.
- The default ICE list contains the free Google and Cloudflare STUN servers.
- A deployment can replace the list with `VITE_ICE_SERVERS`. This is the place for a future TURN server.
- Signaling uses the RTDB relay, not Firestore transactions.
- The kernel waits for full ICE gathering and does not use trickle ICE. This keeps signaling to one message per direction.
- If WebRTC fails, the session continues on the RTDB relay.

## 6. Firebase Budget Rules

### Canvas Frame Rate

`PhaserHost` and `mountPhaser()` accept `fps: 30 | 60`. The default target and hard limit are 60 frames per second.
The Farm canvas selects 30. Use 60 for spatial movement or action games. Use 30 for mostly static scenes.
React panels have no Phaser loop. Separate React animations keep their own timing. Hidden Phaser scenes stop their loops.
Rendering limits do not change simulation ticks or network update rates. Archetypes do not select these limits automatically.

1. Run `pnpm measure:budget` before and after a sync change. Compare the files in `.state/budget/`.
2. If a listener follows data that you do not show or detect, remove it.
3. If one write changes data that most players do not look at, move that data to a part.
4. If a value is immutable, load it through the content store.
5. If a feature needs a Cloud Function, ask a maintainer. The default answer is no.

## 7. Cloud Functions

The design needs zero Cloud Functions. Only two future cases can justify one:

1. Short-lived TURN credentials, because the TURN key cannot be in the client.
2. A scheduled cleanup of old RTDB nodes or old appearance payloads.

If a maintainer enables one, use a callable function with authentication and App Check. Set `maxInstances: 1`. Never add a trigger on high-frequency documents such as Farm parts or `/pos`.

## 8. Checklist for a New Game

1. Select an archetype from Section 3.
2. Declare `sync` in `defineGame()`.
3. Put the rules in `model/` as pure functions.
4. Give each fact one writer.
5. Use `watchPart()` only for the parts that the player looks at or acts on.
6. Load images and specs through the content store.
7. Run `pnpm measure:budget` and attach the result to the Pull Request.

## 9. Implementation Status

| Part                          | Status  | Code                                                                                 |
| ----------------------------- | ------- | ------------------------------------------------------------------------------------ |
| Single-document `GameRoom`    | Done    | `apps/client/src/kernel/firebase/game-room.service.ts`                               |
| Lobby position feed gate      | Done    | `GatedFeed` in `apps/client/src/kernel/firebase/position.service.ts`                 |
| Lobby appearance view culling | Done    | `personalInView` in `apps/client/src/engine/scenes/lobby-entity-appearance.layer.ts` |
| Budget measurement            | Done    | `apps/client/e2e/budget/`                                                            |
| Sync manifest                 | Planned | —                                                                                    |
| Partitioned room              | Planned | —                                                                                    |
| Feed registry                 | Planned | —                                                                                    |
| Interest tracker              | Planned | —                                                                                    |
| Content store                 | Done    | `apps/client/src/kernel/host/content-store.service.ts`                               |
| Tokens                        | Planned | —                                                                                    |
| Live channels                 | Planned | —                                                                                    |
| Peer sessions in the kernel   | Planned | —                                                                                    |
