# T3 Gather — Architecture & Implementation Plan

This document specifies the streamlined **Microkernel Architecture**, module boundaries, **Frontend Engine vs. React UI vs. Firebase BaaS** responsibilities, **Plugin SDK**, **Entry-Point Data Flow**, **Security & One-Stop CI/CD**, and phased implementation plan for **T3 Gather**.

---

## 1. Architectural Philosophy: Minimal Microkernel (Zero Bloat)

T3 Gather is a **Microkernel platform** sized for a **~30-person company team**:

1. **Minimal, Fixed Kernel (`kernel/`)**: Owns *only* platform plumbing and shared base models—auth, event bus, Firebase sync wrappers (Firestore + RTDB), and plugin host. **Zero business features** live inside `kernel/`, and **no duplicate `memory/` mock backend** lives in `src/`.
2. **Everything Business Is a Plugin (`plugins/`)**: Lobby, Group/Inbox Chat (teammates only, no Agent), Game Mini-Apps (QQ Farm, Gomoku), and UI Skins (Default, Seer Starship, Pokemon-style) all consume the single `kernel/sdk.ts` contract.
3. **Engine vs. React UI Separation (`engine/` vs. `ui/`)**:
   - **`engine/`** is a Phaser-based 2D game kit (non-React, aliased to Phaser 4.2.1's Arcade-physics build in `vite.config.ts`) driving scene hosting (`mountPhaser`), manifest-based asset/animation loading, focus-safe keyboard input, tile collision, image/sprite-sheet avatars, 5Hz→60fps client movement interpolation, and `LobbyScene`.
   - **`ui/`** is a thin React 19 Workbench providing the auth gate, layout slots (`stage`, `sidebar`, `topbar`, `modal`) supporting both React components and framework-neutral `mount(container, runtime)` surfaces, game overlays, and the toast area.
4. **One-Stop Serverless Firebase Backend (`apps/firestore/`) + GitHub Actions CI/CD**: Firebase Auth (company Google Workspace Sign-In) + Cloud Firestore (durable state & atomic transactions) + Firebase RTDB (managed WebSocket for ephemeral presence & coordinates), deployed together in one command (`firebase deploy --only firestore,database,hosting`). Fits within Firebase's Spark free tier with zero admin APIs and zero Cloud Functions needed for v1.

---

## 2. Responsibility Split

React is **not** a Backend-for-Frontend (BFF); it is purely the declarative UI layer overlaid on the 2D canvas.

| Layer | Technology | Owns | Explicitly Excludes |
| --- | --- | --- | --- |
| **`shared/`** | Pure TypeScript + `zod/mini` (+ stateless React primitives in `shared/components/`) | Stateless shared types (`types.ts`), constants, pure helpers (`helpers/`), document DTO schemas (`data/`), asset manifest & lobby theme DTOs/resolver (`assets/`, `lobby/`), reusable dumb UI components | Zustand stores, Firebase SDK, runtime React outside `shared/components/` (type-only `import type` from `react` is allowed), business logic, upward imports |
| **`kernel/`** | TypeScript + `zustand/vanilla` + `zod/mini` + Firebase SDK (inside `kernel/firebase/` only) | Pure backend ports (`ports/`), shared core stores (`PluginHost` owning slots/skin/sidebar/modal/activeGame/toast), `EventBus`, `sdk.ts`, Firebase Auth / Firestore / RTDB adapters (`firebase/`) | Business logic (lobby, chat, games), runtime React imports (type-only `import type` from `react` is allowed) |
| **`engine/`** | TypeScript + Phaser 4.2.1 (Arcade-physics build alias) | `PhaserHost`/`mountPhaser`, manifest `AssetLoader` (SVG, image, spritesheet, atlas, animations), focus-safe `DirectionInput`, `World` tilemap & collision, **≤5Hz network → 60fps client step interpolation**, image/sprite-sheet `AvatarService`, `LobbyScene`, public `kit.ts` facade | React, Zustand, Zod, Firebase SDK, chat/auth business logic |
| **`ui/`** | React 19 + `zustand` + Tailwind CSS 4 | **UI Entry Point (`ui/index.tsx`)** rendering slots (`Component` or `mount`), game overlays + typed per-game `channel`, toast area, Auth gate (`SignInView.tsx`), `:root[data-skin="<id>"]` theme tokens | Duplicate slot/skin state, 60fps animation loops, direct Firebase calls, `engine/` or `plugins/` imports |
| **`plugins/`** | TypeScript + React (panels/overlays) or Phaser via `engine/kit.ts` (scene games) + data-only skins | All user-facing features: `lobby`, `chat` (Group + DM, no Agent), `games/*` (`layout: 'scene' | 'panel'`), `skins/*` (data + real SVG/PNG/WebP resources only) | Direct Firebase SDK imports, importing sibling plugins or their stores, modifying `kernel/`, non-kit `engine/` imports outside `plugins/lobby/` |
| **`apps/firestore/`** | Firebase Auth, Firestore Rules, RTDB Rules | Company Google verified-email allowlist, reactive state sync, atomic transactions, security rules enforcement | Exposed admin/approval APIs, unnecessary Cloud Functions |

---

## 3. Streamlined File Structure (Zero Boilerplate Files)

```text
t3-gather/
├── .github/
│   └── workflows/
│       └── deploy.yml                    # CI/CD: check → rules/integration tests → build rules → build → deploy → live smoke
├── apps/
│   ├── client/
│   │   ├── .dependency-cruiser.cjs       # Declarative layer & library boundary rules (`pnpm lint:deps`)
│   │   ├── eslint.config.js              # ESLint flat config (TS, React hooks/refresh, no-comments)
│   │   ├── vite.config.ts                # Vite + Tailwind 4 + Phaser Arcade-build alias + Vitest config
│   │   ├── src/                          # Production code only (PascalCase for UI/scenes, kebab-case otherwise)
│   │   │   ├── main.tsx                  # Composition entry (temporary demo + Firebase emulator wiring; mounts ui/ in 2b)
│   │   │   ├── index.css                 # Base styles & CSS tokens
│   │   │   │
│   │   │   ├── shared/                   # Stateless Shared Layer (Zero stores, zero Firebase, zero upward imports)
│   │   │   │   ├── constants.ts          # Shared immutable constants
│   │   │   │   ├── types.ts              # Shared domain & event types (User, AvatarSpec, GridPosition, KernelEvents)
│   │   │   │   ├── helpers/              # Pure stateless helpers (index.ts, throttler.ts, zod.helper.ts)
│   │   │   │   ├── data/                 # Document DTO schemas (common, member, conversation, game, presence)
│   │   │   │   ├── assets/               # AssetManifest DTO schemas & validator (manifest.dto.ts)
│   │   │   │   ├── lobby/                # LobbyTheme DTO & fallback resolver (theme.dto.ts, theme.resolver.ts)
│   │   │   │   └── components/           # Reusable dumb React UI primitives (added only when shared across 2+ plugins)
│   │   │   │
│   │   │   ├── kernel/                   # Fixed Minimal Core (zustand/vanilla stores + EventBus + Firebase adapters)
│   │   │   │   ├── constants.ts          # Kernel host/toast configuration constants
│   │   │   │   ├── types.ts              # Plugin contracts (Feature, Game, Skin, Runtime, SlotEntry, HostApi)
│   │   │   │   ├── sdk.ts                # Single public contract re-exporting shared/ + ports types + kernel factories
│   │   │   │   ├── event-bus.ts          # Typed cross-plugin EventBus (emit / on / clear)
│   │   │   │   ├── host/                 # PluginHost (plugin.host.ts, feature.scope.ts, slot.registry.ts, toast.service.ts)
│   │   │   │   ├── ports/                # Pure backend interfaces (auth.port.ts, data.port.ts, presence.port.ts)
│   │   │   │   └── firebase/             # Real Firebase adapters (auth, firestore, game-room, presence, position, session, facade)
│   │   │   │
│   │   │   ├── engine/                   # Phaser 4.2.1 2D Game Kit (Zero React/Zustand/Zod/Firebase)
│   │   │   │   ├── constants.ts          # Engine & Phaser constants
│   │   │   │   ├── types.ts              # Engine contracts (WorldMap, MotionState, LobbyEntity, PhaserHandle)
│   │   │   │   ├── world.ts              # Logical tile grid, collision, interactive portal zones
│   │   │   │   ├── interpolation.ts      # LocalMotion & RemoteMotion (5Hz network -> 60fps smoothing)
│   │   │   │   ├── asset-loader.ts       # Manifest-driven Phaser loader (SVG, image, spritesheet, atlas, anims)
│   │   │   │   ├── host.ts               # PhaserHost lifecycle & mountPhaser() helper
│   │   │   │   ├── input.ts              # Focus-safe DirectionInput (no global capture)
│   │   │   │   ├── avatar.ts             # Image/sprite-sheet AvatarService & compliance validation
│   │   │   │   ├── kit.ts                # Public engine facade imported by mini-game plugins
│   │   │   │   └── scenes/               # LobbyScene.ts & lobby-entity.layer.ts
│   │   │   │
│   │   │   ├── ui/                       # React 19 UI Entry Point (Milestone 2b: index.tsx, SignInView.tsx)
│   │   │   │
│   │   │   └── plugins/                  # Isolated Business Features & Data-Only Skins
│   │   │       ├── lobby/                # Milestone 2b: 2D Launch Hall plugin
│   │   │       ├── chat/                 # Milestone 2b: Team Group Chat + 1-on-1 Direct Inbox (no Agent)
│   │   │       ├── skins/
│   │   │       │   ├── default/          # Built-in default skin (plugin.ts + SVG tiles + PNG portal/avatar)
│   │   │       │   └── dev-night/        # Temporary second skin proving theme swap & frame-list animations
│   │   │       └── games/                # Milestone 4: scene & panel mini-games (e.g., qq-farm/, gomoku/)
│   │   │
│   │   ├── tests/                        # Vitest unit & *.emulator.test.ts suites mirrored by layer
│   │   └── e2e/                          # Playwright browser tests (smoke.spec.ts, demo.spec.ts)
│   │
│   └── firestore/                        # Workspace package @t3-gather/firestore (Rules, Indexes & Emulator CLI)
│       ├── package.json                  # Pinned firebase-tools, rules:build, emulators, test:emulator, lint
│       ├── eslint.config.js              # ESLint flat config (Node globals, no-comments)
│       ├── allowlist.example.json        # Tracked template (no real emails; emulator mode only)
│       ├── allowlist.local.json          # Gitignored (*.local.json) local allowlist (CI uses Secret ALLOWLIST_EMAILS)
│       ├── firestore.rules.tmpl          # Firestore rules template (compares SHA-256 hashed emails)
│       ├── database.rules.tmpl.json      # RTDB rules template (ephemeral /status and /pos only)
│       ├── .generated/                   # Gitignored compiled rules targeted by firebase.json (never committed)
│       ├── firestore.indexes.json        # Composite indexes
│       ├── build-rules.mjs               # Compiles ALLOWLIST_EMAILS / local file into .generated/ rules
│       └── tests/                        # Rule builder unit tests (build-rules.test.mjs) + M3 negative rules suite
├── .prettierrc.json                      # Root Prettier config shared across all workspace packages
├── firebase.json                         # Emulators (Auth 9099, Firestore 8080, RTDB 9000, UI 4000) & rules targets
├── checkignore.json                      # `mc-check` file-structure allowlist for apps/client/src/
└── docs/
    ├── ARCHITECTURE.md
    ├── PLAN.md
    └── plans/
        ├── milestone-1-implementation-plan.md
        └── milestone-2a-implementation-plan.md
```

---

## 4. Dependency & Boundary Rules

```text
                       +-------------------+
                       |     main.tsx      |  Bootstraps kernel + discovers plugins
                       +---------+---------+
                                 |
          +----------------------+----------------------+
          v                      v                      v
     +---------+           +-----------+          +------------+
     |   ui/   |           |  plugins/ |          |  engine/   |
     | (React) |           | (Features)|          | (2D Canvas)|
     +----+----+           +-----+-----+          +-----+------+
          |                      |                      |
          |                      v                      |
          |              +---------------+              |
          +------------->|  kernel/sdk   |<-------------+
                         +-------+-------+
                                 |
                                 v
                       +-------------------+
                       |      kernel/      |  EventBus, PluginHost, firebase/
                       +-------------------+
```

### Enforced Static Rules (`.dependency-cruiser.cjs`, `eslint.config.js`, `checkignore.json`)

0. **Root `src/` allowlist (`checkignore.json`)**: Only `main.tsx` and `index.css` live directly at `apps/client/src/`; production code stays strictly in the 5 layers while unit tests live in `apps/client/tests/`.
1. **`shared/`** is strictly stateless—never imports `zustand`, `immer`, `firebase/*`, `kernel/`, `engine/`, `ui/`, or `plugins/`. Type-only `react` imports (`import type`) are permitted; runtime `react` is restricted to `shared/components/`. Uses `zod/mini` only.
2. **`kernel/`**:
   - Pure `kernel/` (excluding `kernel/firebase/`) never imports runtime `react` (type-only `import type` is allowed), React `zustand` (uses `zustand/vanilla` + `immer` only), `firebase/*`, `ui/`, `engine/`, or `plugins/`. Uses `zod/mini` only.
   - `kernel/firebase/` never imports runtime `react`, `ui/`, `engine/`, or `plugins/`.
3. **`engine/`** never imports `react`, `react-dom`, `zustand`, `immer`, `zod`, `clsx`, `lucide-react`, `firebase/*`, `ui/`, `kernel/`, or `plugins/` (imports only `engine/`, `shared/`, and `phaser`).
4. **`ui/`** never imports `firebase/*`, `kernel/firebase/*`, `engine/`, or `plugins/` (reads kernel state via `kernel/sdk.ts`).
5. **`plugins/*`** only imports `kernel/sdk.ts` from `kernel/` and `shared/`:
   - **`phaser`** may be imported only in canvas code (`engine/`, `plugins/lobby/`, `plugins/games/`, and `main.tsx`) and is aliased to Phaser's Arcade-physics build in `vite.config.ts` (saves ~32 KB gzip; loaded lazily in its own chunk).
   - **Games** (`plugins/games/*`) may import **only `engine/kit.ts`** from `engine/` (never internal engine files), plus `phaser` for `layout: 'scene'` games.
   - **Skins** (`plugins/skins/*`) are **data and resource files only** (`.svg`, `.png`, `.webp` imported with `?url`): no `engine/`, no `shared/components/`, and no `node_modules/` packages.
   - Plugins **never** import `firebase/*`, `ui/`, or sibling plugins. Cross-plugin communication uses `EventBus`.

---

## 5. Plugin SDK Contracts (`kernel/sdk.ts`)

All plugins register via manifests discovered automatically at build time (`import.meta.glob`):

```text
React shell (ui/)  ── supplies a <div> container ──▶  mount(container, runtime) -> Dispose
                                                         │
                                                         ├── Lobby stage slot (LobbyScene via mountPhaser)
                                                         └── layout: 'scene' games (kit.mountPhaser + Phaser)
```

- **Feature Plugin** (`plugins/lobby`, `plugins/chat`): `setup(ctx: KernelContext): Dispose` registers entries into Workbench slots (`stage`, `sidebar`, `topbar`, `modal`)—each slot entry accepts either `{ Component }` (React) or `{ mount }` (framework-neutral `MountFn`)—communicates via `ctx.events`, and can send rate-limited notifications via `ctx.host.toast()`.
- **Game Plugin** (`plugins/games/<id>/plugin.ts`): Declares `id`, `name`, `icon`, `defaultRoomId`, optional `lobbyPortal`, `visitLabel`, `supportsInvite`, and one of two layouts:
  - `layout: 'scene'`: `load(): Promise<GameModule<TChannel>>` returning `{ mount }` (built with `kit.mountPhaser()` and zero React), plus an optional lazy React `overlay` component communicating with the scene through a per-game typed `channel` (`EventBusContract<TChannel>`).
  - `layout: 'panel'`: a lazy React `View` receiving `GameRuntimeContext` (`me`, `teammates`, `location`, `now()`, `openRoom<T>()`, `events`, `actions`, `channel`).
  - **Three ways a game can show HTML**: (1) optional React `overlay` + typed `channel` for rich panels (e.g. a shop), (2) Phaser DOM elements via `mountPhaser({ dom: true })` + `this.add.dom(...)` for small world-anchored labels, and (3) `runtime.actions.toast(message, options)` routed to `ui:toast` with kernel-assigned `source` and rate limiting (3 per source per 5 s, 200-char cap).
  - Adding a game requires **zero edits** to `kernel/`, `engine/`, `ui/`, or `apps/firestore/` rules.
- **UI / Skin Plugin** (`plugins/skins/<id>/plugin.ts`): Data-only manifest declaring `id`, `name`, CSS `tokens`, optional lazy `loadStyles()`, and `lobby: LobbyTheme` containing an `AssetManifest` (`svg`, `image`, `spritesheet`, `atlas`, plus range or frame-list `animations`) and tile/portal/nameTag references. Switching skins swaps textures cleanly by namespace and falls back per missing item to the default skin without touching walkability or portal logic.

---

## 6. Entry-Point Data Flow & Realtime Movement

### Page Load Lifecycle
1. **Cold Boot (Unauthenticated) — 0 Database Reads**:
   - `main.tsx` initializes kernel, loads cached `skinId` CSS tokens from `localStorage`, discovers plugin manifests (game Views stay lazy), and listens to `onAuthStateChanged`.
   - Unauthenticated users see `SignInView` with **0 Firestore reads and 0 RTDB reads**.
2. **Authenticated Entry → Lobby Hydration**:
   - User signs in with company Google Workspace email (`sign_in_provider == 'google.com'`, `email_verified == true`).
   - Client checks/upserts `members/{myUid}`. Non-allowlisted accounts immediately receive `permission-denied` and stop on the restricted screen.
   - Allowlisted colleagues enter the Lobby with **4 lightweight parallel subscriptions** (Firestore and RTDB SDK chunks are lazy-loaded only after sign-in):
     1. `Firestore: members/*` (≤ 30 colleague profiles & `avatarSpec`).
     2. `RTDB WebSocket: /status` + `/pos` + `.info/serverTimeOffset` (writes `/status/{myUid}/sessions/{tabId}` with `onDisconnect().remove()` and `/status/{myUid}/lastSeen` with `onDisconnect().set(serverTimestamp())`; derives `onlineCount` live in memory—zero counter drift; publishes active-tab samples to `/pos/{myUid}`).
     3. `Firestore: conversations` headers + active channel's latest 50 `messages` + own `userState/{myUid}` (`readCursors`).
     4. `Firestore: invitations` (`toUid == myUid && status == 'pending'`).
3. **On-Demand / Lazy Loading**:
   - Opening a DM subscribes to that DM's latest 50 `messages`.
   - Entering a game portal lazy-downloads the game JS chunk, updates RTDB `location`, and subscribes to `Firestore: gameRooms/{gameId}__{roomId}`; unsubscribes on exit.

### Two-Tier Movement Netcode (RTDB WebSocket — Free-Tier Safe)
- **Split RTDB Layout (avoids free-tier bandwidth exhaustion & multi-tab avatar jitter)**:
  - `/status/{uid}/sessions/{tabId}`: `{ location, lastSeen }` (rare writes, `onDisconnect().remove()` + user-level `/status/{uid}/lastSeen` via `onDisconnect().set(serverTimestamp())`).
  - `/pos/{uid}`: one entry per user written only by the active/focused tab with compact keys `{ x, y, f, m, t }` (quantised coordinates + timestamp `t` for future buffered linear interpolation).
- **Bandwidth Control**:
  - Local client writes `/pos/{uid}` on movement start, stop, or direction turn, plus at most **5Hz (200ms)** corrections while moving (**0 bytes when idle**).
  - Clients **unsubscribe from `/pos`** whenever `document.hidden` is true or the user is inside a game—snapping straight to latest `/pos` upon returning to the lobby (no wasted background traffic or replay needed).
  - For a 30-person company (~15 active), monthly RTDB download stays around **~0.5–1.5 GB/month**—well within Spark's free **10 GB/month** allowance (Blaze overage is $1/GB).
- **Client Rendering (`engine/interpolation.ts` at 60fps)**: Smoothly interpolates remote teammates toward target positions and drives local 2D pixel walk-cycle frames.

---

## 7. Firebase Data Model, Security & One-Stop CI/CD

### Cloud Firestore Schema (Durable State + Atomic Transactions)
- `members/{uid}`: `{ displayName, avatar, createdAt, updatedAt }` (no `email` or client-writable `role` stored in public member docs)
- `conversations/{conversationId}` (`team-general` or canonical `dm_{minUid}_{maxUid}`):
  - `{ type, title?, participantIds, lastMessageText, lastMessageAt }`
  - `messages/{messageId}`: `{ senderId, body, createdAt }`
- `userState/{uid}`: `{ readCursors: { [conversationId]: Timestamp } }` (single doc per user for all unread cursors)
- `gameRooms/{gameId}__{roomId}`: `{ gameId, roomId, schemaVersion, revision, updatedAt, updatedBy, state }`
- `invitations/{inviteId}`: `{ fromUid, toUid, gameId, roomId, status, createdAt }`

### RTDB Schema (Ephemeral Presence & Split Lobby Positions)
- `status/{uid}/sessions/{tabId}`: `{ location, lastSeen }`
- `status/{uid}/lastSeen`: `serverTimestamp` (preserved on disconnect)
- `pos/{uid}`: `{ x, y, f, m, t }`

### Security Model & GitHub Actions One-Stop CI/CD
- **Threat Model**: Allowlisted colleagues (≤ 30) are trusted; the public Internet, non-allowlisted Google accounts, and network environments (public Wi-Fi, proxy, XSS, stolen tokens) are **untrusted**.
- **Verified Company Google Email Allowlist (Zero Admin APIs, Zero Emails in Git)**:
  - `apps/firestore/build-rules.mjs` reads `ALLOWLIST_EMAILS` (GitHub Secret in CI, or gitignored `allowlist.local.json` locally), validates strict company email format, and compiles rules into gitignored `apps/firestore/.generated/{firestore.rules,database.rules.json}`.
  - **Firestore Rules** compare **SHA-256 hashed lowercased emails** (`hashing.sha256(request.auth.token.email.lower().toUtf8()).toHexString()`) plus `sign_in_provider == 'google.com'` and `email_verified == true`—so even the generated Firestore rules contain no plaintext emails.
  - **RTDB Rules** compare lowercased `auth.token.email.toLowerCase()` + company domain check (staying strictly inside gitignored `.generated/`).
  - Removing a colleague: update `ALLOWLIST_EMAILS` → trigger `workflow_dispatch` (rules propagation blocks new queries within ~1 minute and closes open listeners within ~10 minutes) + disable user in Firebase Console Authentication so tokens cannot refresh.
- **Core Rule Protections**:
  - Field allowlists (`hasOnly`), hex color regex (`^#[0-9a-f]{6}$`), and size caps on all writes.
  - `createdAt == request.time` / `updatedAt == request.time` server timestamps.
  - DM privacy: derive participants from canonical doc ID (`dm_{uidA}_{uidB}`) so reading a non-existent DM never fails `resource.data`, create DMs via transaction, and write messages + `lastMessage*` atomically in a batch verified with `existsAfter`.
  - Atomic game rooms: `revision == resource.data.revision + 1` (`1` on create), `roomId` validated against `^[A-Za-z0-9-]{1,64}$`.
  - Hosting headers in `firebase.json`: `CSP`, `HSTS`, `COOP: same-origin-allow-popups`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `/assets/**` excluded from SPA rewrites with immutable cache headers, and `/__/**` excluded from restrictive frame headers for Firebase Auth.
  - Firebase App Check is deferred until after Milestone 3 so emulator/CI dev flows remain frictionless.

---

## 8. Testing Strategy (High-ROI Only — No Filler Unit Tests)

We intentionally avoid low-value UI snapshot tests and invest in **4 high-signal automated layers**:

1. **Static Architecture & Code Guard (`corepack pnpm lint` + `mc-check`)**: `dependency-cruiser` verifies layer and library boundaries across all imports, ESLint enforces code/comment/hook rules, and `checkignore.json` locks down `apps/client/src/` layout.
2. **Pure Logic Unit Tests (`corepack pnpm test`)**: Fast Vitest Node-environment tests under `apps/client/tests/` covering pure domain logic (`validateManifest`, `ThemeResolver`, helpers, `EventBus`, `PluginHost`, `World`, `LocalMotion`/`RemoteMotion`, `AssetLoader`, `PhaserHost`, `DirectionInput`, `AvatarService`, `LobbyScene`, skin manifests).
3. **Browser End-to-End Tests (`corepack pnpm test:e2e`)**: Playwright Chromium suite under `apps/client/e2e/` verifying real browser boot, lobby canvas rendering, keyboard walking, focus guard, runtime skin switching & persistence, portal mini-game mount/dispose, DOM elements, and toasts.
4. **Firebase Emulator Integration & Post-Deploy Smoke (`corepack pnpm test:emulator`, expanded in Milestone 3)**:
   - Multi-client Auth + Firestore + RTDB emulator suite (`apps/client/tests/kernel/firebase/*.emulator.test.ts` via `firebase emulators:exec`) verifying allowlist enforcement, pre-signOut cleanup, presence `onDisconnect`, `/pos` throttling/pausing, DM privacy, and atomic `gameRooms` `revision + 1` transactions.
   - Milestone 3 adds the full negative security rules suite (`apps/firestore/tests/`) and live post-deploy smoke in GitHub Actions verifying Hosting HTTP `200`, Security Headers (`CSP`/`HSTS`), and unauthenticated DB rejection (`401`/`403`).

---

## 9. Phased Implementation Plan

### Milestone 1 — Minimal Kernel Core, Shared Layer, Phaser Game Kit, Theme Skins & Boundary Guard (Completed)
- Installed toolchain (`phaser@^4.2.1` aliased to Arcade-physics build, `zustand`, `zod`, `immer`, `clsx`, `lucide-react`, Tailwind 4, Vitest, Playwright, Prettier, ESLint, `dependency-cruiser`) and removed scaffold `App.tsx`/`firebase.ts`
- `apps/client/src/shared/` (`constants.ts`, `types.ts`, `helpers/`, `assets/manifest.dto.ts`, `lobby/theme.{dto,resolver}.ts`)
- `apps/client/src/kernel/` (`constants.ts`, `types.ts`, `event-bus.ts`, `sdk.ts`, `host/{plugin.host,feature.scope,slot.registry,toast.service}.ts`)
- `apps/client/src/engine/` (`constants.ts`, `types.ts`, `world.ts`, `interpolation.ts`, `asset-loader.ts`, `host.ts`, `input.ts`, `avatar.ts`, `kit.ts`, `scenes/{LobbyScene,lobby-entity.layer}.ts`)
- Pulled forward `apps/client/src/plugins/skins/default/` and added temporary `dev-night/` (SVG tiles + PNG portal/avatar sprites) plus a temporary playable browser demo in `apps/client/src/main.tsx` (replaced in Milestone 2b by `plugins/lobby/` and `ui/`)
- **DoD**: `corepack pnpm check`, `build`, `lint`, `test`, `test:e2e`, `format:check`, and `mc-check` file-structure all pass cleanly.

### Milestone 2a — Firebase Adapters & Local Emulator Wiring (Completed)
- Pure contracts: `apps/client/src/shared/data/{common,member,conversation,game,presence}.dto.ts` (`zod/mini` schemas, epoch-ms timestamps) and `apps/client/src/kernel/ports/{auth,data,presence}.port.ts` (type re-exported through `kernel/sdk.ts`)
- Firebase adapters under `apps/client/src/kernel/firebase/`: `config.resolver.ts` (dev emulator forced to `demo-t3-gather`), `firebase.client.ts` (eager Auth, lazy Firestore + RTDB chunk via `data.layer.ts`), `auth.adapter.ts` (Google Sign-In + `beforeSignOut` hooks), `firestore.adapter.ts` + `converter.helper.ts` + `collection.registry.ts` + `game-room.service.ts` (atomic `revision + 1` transactions), `presence.adapter.ts` + `presence.helper.ts` + `position.service.ts` (split `/status` + `/pos`, `.info/serverTimeOffset`, active-tab 5 Hz quantized writes, pause on hidden/in-game), `session.service.ts`, and `index.ts` facade wired in `main.tsx`
- Workspace package `@t3-gather/firestore` (`apps/firestore/{package.json,eslint.config.js,allowlist.example.json,firestore.rules.tmpl,database.rules.tmpl.json,build-rules.mjs,tests/build-rules.test.mjs}`) compiling into gitignored `.generated/`, plus `firebase.json` emulators configuration and root-shared `.prettierrc.json`
- **DoD**: `corepack pnpm check`, `build`, `lint`, `test`, `format:check`, `test:e2e`, `maintainable-check`, and `corepack pnpm test:emulator` (22 multi-client Auth/Firestore/RTDB emulator tests) all pass; two-tab browser verification confirms live Auth, presence roster, and `/pos` sync against `corepack pnpm emulators`.

### Milestone 2b — React UI Entry Point, Default Skin, Lobby Plugin & Chat Plugin
- `apps/client/src/ui/{index,SignInView}.tsx`
- `apps/client/src/plugins/skins/default/` (scoped under `:root[data-skin="default"]`)
- `apps/client/src/plugins/lobby/` (2D launch hall, avatar customizer, WASD/Arrow movement with input-focus guard, portal prompts, teammate directory)
- `apps/client/src/plugins/chat/` (Group `#general` + Direct Inbox, unread badges via `userState/{uid}`, no Agent)
- **DoD**: Full interactive lobby & chat runs cleanly against Firebase Emulator across multiple browser tabs.

### Milestone 3 — Security Hardening, Emulator Negative Rules Suite & GitHub Actions CI/CD
- Hardened Firestore & RTDB rules (SHA-256 hashed allowlist in Firestore, DM ID-based rules, batch `existsAfter`, `revision + 1`, hex color validation) + composite indexes
- `apps/firestore/tests/` (Firebase Emulator multi-client integration & negative security tests)
- Hosting security headers (`CSP`, `COOP: same-origin-allow-popups`, `HSTS`) + `.github/workflows/deploy.yml` (Workload Identity Federation, Java 21 emulator tests, live smoke)
- **DoD**: Emulator negative security tests pass 100%; GitHub Actions one-stop deploy & live smoke pass.

### Milestone 4 — QQ Farm Game Plugin & Second UI Skin Plugin
- `apps/client/src/plugins/games/qq-farm/`
- Second UI skin under `apps/client/src/plugins/skins/` (using original art and names)
- **DoD**: Both drop in with **zero edits** to `kernel/`, `engine/`, `ui/`, or `apps/firestore/` templates, verified by E2E and Pre-Launch Security Gate.
