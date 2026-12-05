# T3 Gather — Architecture & Implementation Plan

This document specifies the streamlined **Microkernel Architecture**, module boundaries, **Frontend Engine vs. React UI vs. Firebase BaaS** responsibilities, **Plugin SDK**, **Entry-Point Data Flow**, **Security & One-Stop CI/CD**, and phased implementation plan for **T3 Gather**.

---

## 1. Architectural Philosophy: Minimal Microkernel (Zero Bloat)

T3 Gather is a **Microkernel platform** sized for a **~30-person company team**:

1. **Minimal, Fixed Kernel (`kernel/`)**: Owns *only* platform plumbing and shared base models—auth, event bus, Firebase sync wrappers (Firestore + RTDB), and plugin host. **Zero business features** live inside `kernel/`, and **no duplicate `memory/` mock backend** lives in `src/`.
2. **Everything Business Is a Plugin (`plugins/`)**: Lobby, Group/Inbox Chat (teammates only, no Agent), Game Mini-Apps (QQ Farm, Gomoku), and UI Skins (Default, Seer Starship, Pokemon-style) all consume the single `kernel/sdk.ts` contract.
3. **Engine vs. React UI Separation (`engine/` vs. `ui/`)**:
   - **`engine/`** is a pure TypeScript 2D spatial engine (non-React) driving 60fps Canvas rendering, tile collision, pixel walk cycles, and 100ms→60fps client step interpolation.
   - **`ui/`** is a thin React 19 Workbench providing the auth gate and layout slots (`stage`, `sidebar`, `topbar`, `modal`) where plugins mount.
4. **One-Stop Serverless Firebase Backend (`apps/firestore/`) + GitHub Actions CI/CD**: Firebase Auth (company Google Workspace Sign-In) + Cloud Firestore (durable state & atomic transactions) + Firebase RTDB (managed WebSocket for ephemeral presence & coordinates), deployed together in one command (`firebase deploy --only firestore,database,hosting`). Fits within Firebase's Spark free tier with zero admin APIs and zero Cloud Functions needed for v1.

---

## 2. Responsibility Split

React is **not** a Backend-for-Frontend (BFF); it is purely the declarative UI layer overlaid on the 2D canvas.

| Layer | Technology | Owns | Explicitly Excludes |
| --- | --- | --- | --- |
| **`shared/`** | Pure TypeScript (+ stateless React primitives in `shared/components/`) | Stateless shared types (`types.ts`), pure helpers (`helpers.ts`), reusable dumb UI components | Zustand stores, Firebase SDK, business logic, upward imports |
| **`kernel/`** | TypeScript + `zustand/vanilla` + Firebase SDK (inside `kernel/firebase/`) | Shared core stores (`auth`, `members`, `presence`, `pluginHost` owning slots/skin/sidebar/modal/activeGame), `EventBus`, `sdk.ts`, Firebase Auth / Firestore / RTDB wrappers | Business logic (lobby, chat, games), React runtime imports |
| **`engine/`** | Pure TypeScript + HTML5 Canvas 2D | 60fps loop + Canvas rendering, tilemap & collision, **≤5Hz network → 60fps client step interpolation**, 2D pixel avatar rendering, portal triggers | React, Zustand, Firebase SDK, chat/auth business logic |
| **`ui/`** | React 19 + `zustand` | **UI Entry Point (`ui/index.tsx`)** rendering slots owned by `pluginHost`, Auth gate (`SignInView.tsx`), `:root[data-skin="<id>"]` theme application | Duplicate slot/skin state, 60fps animation loops, direct Firebase calls, plugin business rules |
| **`plugins/`** | TypeScript + React + isolated per-plugin `zustand` stores | All user-facing features: `lobby`, `chat` (Group + DM, no Agent), `games/*` (QQ Farm, etc.), `skins/*` (visual themes & lobby art) | Direct Firebase SDK imports, importing sibling plugins or their stores, modifying `kernel/` |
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
│   │   ├── src/
│   │   │   ├── main.tsx                  # Composition entry: boot kernel, discover plugins, mount ui/
│   │   │   │
│   │   │   ├── shared/                   # Stateless Shared Layer (Zero stores, zero Firebase, zero upward imports)
│   │   │   │   ├── types.ts              # Shared domain & plugin types (User, AvatarSpec, GridPosition, Plugin contracts)
│   │   │   │   ├── helpers.ts            # Pure stateless helpers (canonicalDmId, throttle, clamp, formatShortTime)
│   │   │   │   └── components/           # Reusable dumb React UI primitives (added only when shared across 2+ plugins)
│   │   │   │
│   │   │   ├── kernel/                   # Fixed Minimal Core (zustand/vanilla stores + EventBus + Firebase)
│   │   │   │   ├── sdk.ts                # Single public contract re-exporting shared/ + kernel service interfaces
│   │   │   │   ├── eventBus.ts           # Typed cross-plugin event bus (emit / on)
│   │   │   │   ├── pluginHost.ts         # Plugin registry, UI slots, active Skin & Game Zustand vanilla store
│   │   │   │   └── firebase/             # Real Firebase adapters (Auth + Firestore + RTDB)
│   │   │   │       ├── auth.ts           # Firebase App init + Google Sign-In
│   │   │   │       ├── firestore.ts      # Firestore doc/collection subscriptions + atomic transactions
│   │   │   │       └── presence.ts       # RTDB WebSocket presence + onDisconnect + serverTimeOffset
│   │   │   │
│   │   │   ├── engine/                   # Pure Frontend 2D Spatial Engine (Zero React/Zustand/Firebase)
│   │   │   │   ├── world.ts              # Logical tile grid, collision, interactive portal zones
│   │   │   │   ├── interpolation.ts      # 100ms network coords -> smooth 60fps client step interpolation
│   │   │   │   ├── pixelAvatar.ts        # 2D pixel character sprite composition & walk frames (shared with editor)
│   │   │   │   └── renderer.ts           # 60fps rAF loop + Canvas 2D renderer calling active Skin art callbacks
│   │   │   │
│   │   │   ├── ui/                       # React 19 UI Entry Point: Switcher + Auth Gate (reads pluginHost store)
│   │   │   │   ├── index.tsx             # UI Entry Point (Kernel Provider + Auth gate + Skin/Stage/Sidebar/Modal switcher)
│   │   │   │   └── SignInView.tsx        # Google Sign-In & restricted-team-access view
│   │   │   │
│   │   │   └── plugins/                  # Isolated Business Features (each owns its own private Zustand store)
│   │   │       ├── lobby/                # 2D Launch Hall plugin (wires engine/ + RTDB presence + portals + avatar editor)
│   │   │       ├── chat/                 # Team Group Chat + 1-on-1 Direct Inbox plugin (no Agent)
│   │   │       ├── skins/
│   │   │       │   └── default/          # Built-in default 2D pixel lobby skin
│   │   │       └── games/                # Added in Milestone 4 (e.g., qq-farm/, gomoku/)
│   │   │
│   │   └── tests/
│   │       └── boundaries.test.mjs       # Static architecture boundary guard (prevents illegal imports)
│   │
│   └── firestore/                        # One-stop Firebase deploy (Rules, Indexes & Emulator Integration Tests)
│       ├── allowlist.example.json        # Tracked template (no real emails)
│       ├── allowlist.local.json          # Gitignored (*.local.json) local test allowlist (CI uses Secret ALLOWLIST_EMAILS)
│       ├── firestore.rules.tmpl          # Firestore rules template (compares SHA-256 hashed emails)
│       ├── database.rules.tmpl.json      # RTDB rules template (ephemeral /status and /pos only)
│       ├── .generated/                   # Gitignored compiled rules targeted by firebase.json (never committed)
│       ├── firestore.indexes.json        # Composite indexes
│       ├── build-rules.mjs               # Compiles ALLOWLIST_EMAILS into .generated/ rules before deploy
│       └── tests/                        # Firebase Emulator multi-client integration & negative security tests
└── docs/
    ├── ARCHITECTURE.md
    └── PLAN.md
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

### Enforced Static Rules (`apps/client/tests/boundaries.test.mjs`)

0. **Root `src/` allowlist**: Only `main.tsx` and `index.css` live directly at `apps/client/src/`; no stray Firebase or app files outside the 5 layers.
1. **`shared/`** is strictly stateless—never imports `zustand`, `firebase/*`, `kernel/`, `engine/`, `ui/`, or `plugins/` (only `shared/components/` may runtime-import `react`).
2. **`kernel/`**:
   - Pure `kernel/` (excluding `kernel/firebase/`) never imports `react`, React `zustand` (uses `zustand/vanilla` only), `firebase/*`, `ui/`, `engine/`, or `plugins/`.
   - `kernel/firebase/` never imports `react`, `ui/`, `engine/`, or `plugins/`.
3. **`engine/`** never imports `react`, `zustand`, `firebase/*`, `ui/`, `kernel/`, or `plugins/` (imports only `engine/` and `shared/`).
4. **`ui/`** never imports `firebase/*`, `kernel/firebase/*`, or plugin internals.
5. **`plugins/*`** only imports from `kernel/sdk.ts` and `shared/` (plus `engine/` for `plugins/lobby` and `engine/pixelAvatar.ts` for any plugin drawing avatars). Plugins **never** import `firebase/*`, `ui/`, or sibling plugins (nor another plugin's Zustand store); dynamic `import()`, `import.meta.glob()`, and unmapped `@/` aliases are checked as well. Cross-plugin communication uses `EventBus`.

---

## 5. Plugin SDK Contracts (`kernel/sdk.ts`)

All plugins register via manifests discovered automatically at build time (`import.meta.glob`):

- **Feature Plugin** (`plugins/lobby`, `plugins/chat`): `setup(ctx: KernelContext): () => void` registers UI into Workbench slots (`stage`, `sidebar`, `topbar`, `modal`) and communicates with other plugins via `ctx.events` (`game:launch`, `chat:open-dm`, `chat:unread-changed`).
- **Game Plugin** (`plugins/games/<id>/plugin.ts`): Declares `id`, `name`, `icon`, `layout: 'panel' | 'scene'`, optional `lobbyPortal`, optional `capabilities` (`defaultRoomId`, `visitLabel`, `supportsInvite`), and a `React.lazy` `View` receiving `GameRuntimeContext` (`me`, `teammates`, `location`, `now()`, `openRoom<T>()`, `events`, `actions`). Adding a game requires **zero edits** to `kernel/`, `engine/`, `ui/`, or `apps/firestore/` rules.
- **UI / Skin Plugin** (`plugins/skins/<id>/plugin.ts`): Declares `id`, `name`, CSS `tokens`, optional lazy `loadStyles()`, and `lobbyArt` Canvas render callbacks (`renderFloorTile`, `renderWallTile`, `renderPortal`, optional `renderAvatarFrame`). Switching skins changes visuals without touching walkability or portal logic.

---

## 6. Entry-Point Data Flow & Realtime Movement

### Page Load Lifecycle
1. **Cold Boot (Unauthenticated) — 0 Database Reads**:
   - `main.tsx` initializes kernel, loads cached `skinId` CSS tokens from `localStorage`, discovers plugin manifests (game Views stay lazy), and listens to `onAuthStateChanged`.
   - Unauthenticated users see `SignInView` with **0 Firestore reads and 0 RTDB reads**.
2. **Authenticated Entry → Lobby Hydration**:
   - User signs in with company Google Workspace email (`sign_in_provider == 'google.com'`, `email_verified == true`).
   - Client checks/upserts `members/{myUid}`. Non-allowlisted accounts immediately receive `permission-denied` and stop on the restricted screen.
   - Allowlisted colleagues enter the Lobby with **4 lightweight parallel subscriptions**:
     1. `Firestore: members/*` (≤ 30 colleague profiles & `avatarSpec`).
     2. `RTDB WebSocket: /presence` + `.info/serverTimeOffset` (writes `/presence/{myUid}/sessions/{tabId}` with `onDisconnect().remove()`; derives `onlineCount` live in memory—zero counter drift).
     3. `Firestore: conversations` headers + active channel's latest 50 `messages` + own `readCursors/{myUid}`.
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

We intentionally avoid low-value unit tests ("tests for the sake of coverage") and invest in **3 high-signal automated layers**:

1. **Static Boundary Guard (`apps/client/tests/boundaries.test.mjs`)**: Verifies strict import isolation across `kernel/`, `engine/`, `ui/`, and `plugins/` in <1s.
2. **Firebase Emulator Integration & Negative Security Suite (`apps/firestore/tests/`)**: Runs real multi-client Auth + Firestore + RTDB emulators verifying:
   - Unauthenticated and non-allowlisted Google accounts (including spoofed display names) are blocked on **both** Firestore and RTDB.
   - Presence multi-tab join, live coordinate sync, and `onDisconnect` cleanup.
   - Group chat persistence and strict DM privacy isolation (3rd colleague blocked).
   - Concurrent `gameRooms` transactions (`revision + 1` conflict retry and stale overwrite rejection).
3. **End-to-End & Post-Deploy Smoke Checks**:
   - Local/CI E2E verifying real browser boot, 2D lobby render, avatar movement, chat, and portal game mount.
   - Live post-deploy smoke in GitHub Actions verifying Hosting HTTP `200`, Security Headers (`CSP`/`HSTS`), and unauthenticated DB rejection (`401`/`403`).

---

## 9. Phased Implementation Plan

### Milestone 1 — Minimal Kernel Core, Shared Layer, 2D Engine & Hardened Boundary Guard
- Install `zustand` in `@t3-gather/client` and replace scaffold `App.tsx`/`firebase.ts`
- `apps/client/src/shared/{types,helpers}.ts`
- `apps/client/src/kernel/{sdk,eventBus,pluginHost}.ts` (single owner of slots, skin, sidebar, modal, activeGame)
- `apps/client/src/engine/{world,interpolation,pixelAvatar,renderer}.ts`
- `apps/client/tests/boundaries.test.mjs` (including negative self-test fixture)
- **DoD**: `corepack pnpm check`, `corepack pnpm build`, and `boundaries.test.mjs` pass cleanly.

### Milestone 2a — Firebase Adapters & Local Emulator Wiring
- `apps/client/src/kernel/firebase/{auth,firestore,presence}.ts` (split `/status` + `/pos`, kernel-owned presence connect & pre-signOut cleanup, emulator auto-connect in dev)
- `apps/firestore/{allowlist.example.json,firestore.rules.tmpl,database.rules.tmpl.json,build-rules.mjs}` generating into gitignored `.generated/`
- **DoD**: Firebase Emulator boots cleanly with generated dev rules; Auth + Firestore + RTDB adapters connect and sync end-to-end.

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
