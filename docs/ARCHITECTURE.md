# T3 Gather — Architecture

T3 Gather is a team virtual office and social mini-game platform built on a **Microkernel Architecture** with React 19, TypeScript, Phaser 4, Vite, and Firebase (Auth, Cloud Firestore, Realtime Database, and Hosting).

## 1. Architectural Principles

1. **Minimal, Fixed Kernel (`kernel/`)**: Owns platform plumbing only—authentication, event bus, Firebase sync adapters (Firestore + RTDB), team directory, game runtime host, asset library service, and plugin lifecycle. Zero gameplay or UI business logic lives in `kernel/`.
2. **Feature Isolation via Plugins (`plugins/`)**: Lobby, unified team/assistant chat, auto-update notes, local T3 link, mini-games (`qq-farm`, `personal-base`), and data-only skins (`default`, `dev-night`, `pokemon`) all consume the single `kernel/sdk.ts` contract and are discovered via `import.meta.glob`.
3. **Engine vs. React UI Separation (`engine/` vs. `ui/`)**:
   - `engine/` is a framework-free Phaser 4 (Arcade-physics build alias) 2D kit providing scene hosting (`mountPhaser`), manifest-driven asset/animation loading, focus-safe keyboard input, tile collision/pathfinding, avatar/action sheets, elemental reactions/projectiles, 5 Hz-to-60 fps client interpolation, and `LobbyScene`.
   - `ui/` is a thin React 19 workbench providing the Google auth gate, centered 16:9 landscape frame (Webpage and Preview modes), layout slots (`stage`, `sidebar`, `topbar`, `modal`), game overlays with typed per-game channels, panel dialogs, and toasts.
4. **Serverless Firebase Backend (`apps/firestore/`) + Optional Local T3 Helper (`apps/t3-link/`)**:
   - Production uses Firebase Auth (company Google allowlist), Cloud Firestore (durable state & atomic transactions), and Firebase RTDB (ephemeral presence, positions, and projectile FX).
   - `apps/t3-link/` is an optional localhost-only helper for sharing aggregate T3 activity and answering `@T3` / `@agent` questions without storing conversations in Firebase.

## 1.1 Platform Assumptions

Keep every design and change aligned with these core assumptions:

1. **Team model:** ~30 trusted company teammates sign in with verified Google accounts on the compiled allowlist. Public internet users are untrusted.
2. **Serverless Spark free tier:** Production runs on Firebase Auth, Firestore, RTDB, and Hosting with zero Cloud Functions and zero Firebase Storage.
3. **Hard quota budgets:**
   - Firestore single document limit: 1 MiB (`qq-farm__team-farm` caps at 50 players, 999 stock per product, 20 activity logs).
   - RTDB monthly download budget: 10 GB (`/pos/{uid}` publishes at most 5 Hz while moving, 0 bytes idle, and pauses when hidden or in-game).
   - Shared account asset library (`assetLibraries/{uid}`): 8 slots per account, maximum 32,768 characters per rasterized PNG data URL.
   - Shared office artwork overrides (`sceneObjects`): up to 64 active overrides per skin.
   - Personal Base: 12x8 placement grid, 24 furniture items, 500 decorating coins, owner-only edits.
   - Farm T3 vouchers: 100 vouchers/hour from real observed local T3 activity, capped at 1,200 vouchers per UTC day.
4. **Live save compatibility:** Real teammates have live production documents (`members/*`, `assetLibraries/*`, `gameRooms/*`, `sceneObjects/*`). Never wipe, overwrite, or break older saves. Always default missing fields safely.
5. **Local emulator sandbox:** All local development and CI tests run against `demo-t3-gather` emulators. Contributors never need production secrets.
6. **Peer-client social combat:** Arena duels validate HP bounds (10–500) in RTDB rules without an authoritative anti-cheat server.
7. **Peer-to-peer arena connections:** Water Balloon Arena starts two connection paths at the same time: a WebRTC data channel (free public STUN servers from Google and Cloudflare, no TURN) and an RTDB relay. The session sends through WebRTC when it is open and through the relay when it is not. The relay adds latency because RTDB is in Singapore (`asia-southeast1`), so it is not suitable for frame-exact games such as fighting games. The ICE server list is injected configuration, so a TURN service can replace or join the relay later.
8. **Local T3 integration:** `apps/t3-link/` runs only on `127.0.0.1:17879` and shares aggregate active status or transient Q&A replies without writing conversations to Firebase.

## 2. Workspace Layout

```text
t3-gather/
├── .agents/skills/                        # On-demand agent skills (asd-ste100, gather-pr-gate, gather-dev-cheatsheet)
├── .githooks/pre-push                     # Local fast pre-push verification hook
├── .github/
│   ├── CODEOWNERS                         # Required maintainer review for Tier 3 protected paths
│   ├── PULL_REQUEST_TEMPLATE.md           # Mandatory PR checklist
│   ├── copilot-instructions.md            # Native GitHub Copilot Code Review rubric
│   └── workflows/deploy.yml               # CI verification (all PRs/pushes) + main-only deploy
├── apps/
│   ├── client/                            # @t3-gather/client (React 19 + Phaser 4 + Vite)
│   │   ├── .dependency-cruiser.cjs        # Layer & package import boundary rules
│   │   ├── eslint.config.js               # ESLint flat config (TS, React hooks, no-comments)
│   │   ├── src/
│   │   │   ├── main.tsx                   # Composition root: Firebase backend + plugin boot
│   │   │   ├── index.css                  # Base styles & theme tokens
│   │   │   ├── shared/                    # Stateless types, constants, helpers, Zod DTOs, dumb UI
│   │   │   ├── kernel/                    # EventBus, PluginHost, ports/, firebase/ adapters, sdk.ts
│   │   │   ├── engine/                    # Phaser 4 2D kit, scenes/LobbyScene.ts, public kit.ts
│   │   │   ├── ui/                        # Thin React 19 workbench, auth gate, game/dialog shells
│   │   │   └── plugins/
│   │   │       ├── auto-update/           # Version polling, Reload prompt & release notes
│   │   │       ├── chat/                  # Group #general, 1-on-1 DM, @T3/@agent composer
│   │   │       ├── lobby/                 # 2D office hall, avatars, arena, artwork workshop
│   │   │       ├── t3-link/               # Opt-in client for local apps/t3-link helper
│   │   │       ├── games/
│   │   │       │   ├── personal-base/     # Owner-editable 12×8 decorating room
│   │   │       │   └── qq-farm/           # Isometric shared social farming scene + overlay
│   │   │       └── skins/
│   │   │           ├── default/           # Built-in office skin & pixel assets
│   │   │           ├── dev-night/         # Alternate theme proving runtime skin swap
│   │   │           └── pokemon/           # Alternate office theme
│   │   ├── tests/                         # Vitest unit & *.emulator.test.ts suites (mirrored)
│   │   └── e2e/                           # Playwright emulator, multiplayer, UI, cloud & live tests
│   ├── firestore/                         # @t3-gather/firestore (Rules templates, builder & tests)
│   └── t3-link/                           # @t3-gather/t3-link (Optional local T3/ACP helper)
├── scripts/
│   └── checks/                            # Tier 3 protected checks (safety-check, verify-pr, setup-hooks)
├── checkignore.json                       # Enforced apps/client/src/ directory & file-type policy
├── firebase.json                          # Emulators, rules targets & Hosting security headers
├── AGENTS.md                              # Always-on assumptions, file portal, and agent rules
├── CLAUDE.md                              # Thin Claude Code entry pointing to AGENTS.md
└── CONTRIBUTING.md                        # Contributor tiers, local setup & PR review workflow
```

## 3. Layer Responsibilities & Enforced Boundaries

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

Boundaries are enforced statically by `apps/client/.dependency-cruiser.cjs` (`pnpm lint`), `apps/client/eslint.config.js`, and `checkignore.json` (`pnpm check:safety`):

| Layer      | Owns                                                                                                                                                                      | Enforced Restrictions                                                                                                                                                                                |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `shared/`  | Stateless types, constants, pure helpers, `zod/mini` DTOs, asset/lobby resolvers, shared dumb UI (`shared/components/`)                                                   | No `zustand`, `immer`, `firebase/*`, or upward imports; runtime React only in `shared/components/`                                                                                                   |
| `kernel/`  | Pure backend ports (`ports/`), vanilla Zustand `PluginHost`, `EventBus`, `TeamDirectory`, `GameRuntimeService`, `AssetLibraryService`, `sdk.ts`, and `firebase/` adapters | Pure `kernel/` never imports `firebase/*`, runtime React, React `zustand`, `ui/`, `engine/`, or `plugins/`                                                                                           |
| `engine/`  | `PhaserHost`/`mountPhaser`, `AssetLoader`, `DirectionInput`, `World`, `LocalMotion`/`RemoteMotion`, `AvatarService`, projectiles/reactions, `LobbyScene`, public `kit.ts` | Zero React, Zustand, Zod, Firebase, `kernel/`, `ui/`, or `plugins/` imports                                                                                                                          |
| `ui/`      | Workbench shell, auth gate, layout slots, panel dialogs, active game layer, toast area, display mode & skin tokens                                                        | Never imports `firebase/*`, `kernel/firebase/`, `engine/`, or `plugins/`                                                                                                                             |
| `plugins/` | Isolated features, mini-games (`layout: 'scene' \| 'panel'`), and data-only skins                                                                                         | Imports only `kernel/sdk.ts`, `shared/*`, and (for games) `engine/kit.ts`; never imports `firebase/*`, `ui/`, or sibling plugins; `skins/*` are strictly data + static assets with zero npm packages |

## 4. Plugin SDK Contracts (`kernel/sdk.ts`)

- **Feature Plugins** (`lobby`, `chat`, `auto-update`, `t3-link`): `setup(ctx: KernelContext): Dispose` registers entries into workbench slots (`stage`, `sidebar`, `topbar`, `modal`) using either `{ Component }` (React) or `{ mount }` (framework-neutral DOM mount), talks across plugins via `ctx.events`, and issues rate-limited toasts via `ctx.host.toast()`.
- **Game Plugins** (`plugins/games/<id>/plugin.ts`): Declare `id`, `name`, `icon`, `defaultRoomId`, optional `lobbyPortal`, and either:
  - `layout: 'scene'`: lazy `load()` returning `{ mount }` (built with `engine/kit.ts` `mountPhaser`) plus an optional lazy React `overlay` communicating over a typed per-game `channel`.
  - `layout: 'panel'`: lazy React `View` receiving `GameRuntimeContext` (`me`, `teammates`, `location`, `now()`, `openRoom<T>()`, `events`, `actions`, `channel`).
- **Skin Plugins** (`plugins/skins/<id>/plugin.ts`): Data-only manifests providing CSS `tokens` (scoped via `:root[data-skin="<id>"]`) and a `LobbyTheme` with `AssetManifest` entries (`svg`, `image`, `spritesheet`, `atlas`, `animations`), layout/objects, and fallbacks to `default`.

## 5. Runtime Data Flow & Firebase Model

### Page Load & Realtime Presence

1. **Unauthenticated Cold Boot (0 DB Reads)**: `main.tsx` boots the kernel, applies cached skin/display-mode settings, and renders `SignInView` with zero Firestore or RTDB reads.
2. **Authenticated Entry**: Verified company Google sign-in (`sign_in_provider == 'google.com'`, `email_verified == true`) upserts `members/{uid}`. Non-allowlisted accounts receive `permission-denied` and stop on the restricted screen.
3. **RTDB Bandwidth Control**:
   - `/roster/{uid}/sessions/{tabId}` tracks coarse locations and T3 flags. Global presence reads use this compact feed.
   - `/status/{uid}/sessions/{tabId}` keeps detailed activity for visible users and older clients. Both paths use disconnect cleanup and retain `lastSeen`.
   - `/pos/{uid}` publishes quantized coordinates and stationary action IDs from the active tab at most **5 Hz** while moving (0 bytes idle) and unsubscribes while hidden or inside a game.
   - `/fx/{uid}` carries ephemeral lobby projectile shots, paused alongside `/pos`.
   - `/skillFx/{uid}` carries ephemeral saved skill casts `{ k: 'skill', s, x, y, a, t, n }` on its own feed so projectile shots and skill casts never overwrite each other.
   - `/skillEffects/{uid}` and `/skillVisuals/{uid}` hold separate revision bodies `{ s, spec }`.
     Effect data uses bounded fields with server checks for power, damage, status, and cooldown.
     The client caps effect JSON at 2048 characters. Visual data uses a JSON string capped at 6144 characters.
     The first cast publishes both bodies and the pointer in one atomic update. Repeated casts update only the pointer.
     Receivers load missing parts once from RTDB. They keep 64 revisions per part in persistent local caches.
     Hidden visual effects do not require a visual download. Combat does not wait for visual data.
     Body paths reject broad reads. Each account retains one latest effect body and one latest visual body.
     Disconnect removes the pointer. The bounded shared caches survive another tab closing.
     Receivers never use Firestore to resolve teammate casts. Existing saved skills need no migration.
     Older browser builds do not publish these bodies. Reload clients after release.
   - `/aifx/{uid}` is a small pointer `{ t, x, y }` for one `/ai` effect. `/aifxBody/{uid}` holds the effect spec `{ t, spec }` (at most 16 KB, validated field by field in rules). `/aifxQuota/{uid}` holds the last cast time, the UTC day, and the day count. One multi-path update writes all three, and rules require the same server time `t` in each. Rules allow one effect per 60 seconds and 20 per UTC day. Viewers receive only the pointer. A viewer reads the body once, only when it will play the effect, and keeps it in a local cache (`gather:fx-effects`, last 16 effects). The caster removes the pointer and the body when the effect ends. `onDisconnect` also removes them. Viewers skip effects that already ended and skip the elapsed part of a running effect.
   - `/relay/{gameId}~{roomId}~{round}/{to}/{from}` carries game packets when a direct WebRTC connection is not open. Each sender overwrites one string node (at most 16,000 characters) for each recipient. Only the sender can write the node and only the recipient can read its inbox. `onDisconnect` removes the node. Water Balloon Arena sends inputs with a window of the last 8 packets and frames as the latest packet only, and stops using the relay for a player when WebRTC opens.

4. **Device Caches**:
   - Firestore keeps its cache in memory only. A device copy of Firestore data made every write and acknowledgement wait for IndexedDB, and it did not reduce reads on reload.
   - The content store (`kernel/host/content-store.service.ts`) keeps immutable personal appearance images in IndexedDB with a 64 MiB LRU limit.
   - Each content key contains the package version and the SHA-256 hash. The client checks the hash on every device read.
   - The content store is on by default. If a teammate turns it off in the Gallery, it stays off on that device.
   - Sign-out ends the Firestore session and deletes the content store. It also deletes a Firestore IndexedDB cache that an earlier build left on the device.

### Sync Tiers and Game Archetypes

Each piece of shared state belongs to one sync tier: `durable`, `live`, `peer`, `content`, or `local`. Before you design a new game or change a sync path, read [Sync Architecture and Game Archetypes](sync-architecture.md).

### Cloud Firestore Collections

- `members/{uid}`: `{ displayName, avatar, createdAt, updatedAt }` (no plaintext emails or client-writable roles). Optional fields: `statusText`, `appearanceRef`, and `appearanceHeightTiles` (a number from 0.5 to 3).
- `assetLibraries/{uid}`: Shared 8-slot account image library (rasterized PNG data URLs capped at 32,768 chars each).
- `sceneObjects/{skinId}__{objectId}`: Collaborative per-skin lobby artwork overrides and added decorations (up to 64 active overrides per skin).
- `conversations/{conversationId}` (`team-general` or canonical `dm_{minUid}_{maxUid}`) + `messages/{messageId}`: Group and private teammate chat with atomic batch updates verified by `getAfter`.
- `userState/{uid}`: `{ readCursors }` per-user unread tracking.
- `skills/{uid}`: `{ revision, generatedAt, spec }`, one saved `/skill` (at most 5 KB). Rules check every gameplay field, the power budget, and that the cooldown is at least two times the status duration. `spec.phases` (the visual layers) is stored as a JSON string of at most 2400 characters, because a field-by-field check of seven layers goes above the Firestore limit of 1000 rule expressions. The client cleans every layer when it reads the document. `generatedAt` must equal `request.time`, `revision` must increase by one, and a new save must come at least 10 minutes after the last one. Delete is not allowed.
- `gameRooms/{gameId}__{roomId}`: Generic optimistic-concurrency (`revision + 1`) game state container with game-scoped rule validation (such as `qq-farm` and `personal-base`).
- `invitations/{inviteId}`: Pending game invitations.

## 6. Security, Testing & CI/CD

- **Allowlist Compilation (`apps/firestore/`)**: `build-rules.mjs` compiles verified emails/domains from GitHub Secrets (`ALLOWLIST_EMAILS`, `ALLOWLIST_DOMAINS`) or gitignored `allowlist.local.json` into gitignored `.generated/` rules. Firestore compares SHA-256 email hashes; emulator builds always use tracked `allowlist.example.json`.
- **Automated Verification Layers**:
  1. **Safety & Layout Guard (`pnpm check:safety`)**: Scans for unsafe DOM/eval patterns, leaked secrets, disabled tests, and `checkignore.json` layout compliance.
  2. **Static Type, Lint & Boundary Guard (`pnpm check`, `lint`, `format:check`)**: TypeScript, ESLint (`no-comments`, hooks), Prettier, and `dependency-cruiser`.
  3. **Unit Tests (`pnpm test`, `test:scripts`)**: Fast Vitest / Node tests for pure logic, plugins, rules builder, local T3 helper, and safety checks.
  4. **Emulator Security & Browser E2E (`pnpm test:emulator`, `test:e2e`)**: Negative Firestore/RTDB security tests, multi-client adapter integration, and multi-account Playwright browser scenarios.
- **Deployment**: Every PR and push runs the full CI verification suite with emulator fixtures only. Production deployment to Firebase Hosting + Firestore/RTDB rules runs exclusively from `main` via keyless Google Workload Identity Federation (see [CI and production deployment](ci-cd.md)).
