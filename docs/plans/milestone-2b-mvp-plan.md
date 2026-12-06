# Milestone 2b MVP Plan: Playable Office (Lobby, Shooting, Chat, Farming)

| Field | Value |
| --- | --- |
| Status | In progress |
| Branch | `feat/milestone-2b-mvp`, created from `feat/milestone-2a` @ `f846d49`, with `feat/plugin-qq-farm` merged (`824fcf2`) |
| Goal | A cloud-deployed MVP where 7–8 allowlisted teammates sign in with Google, walk around a Gather-style pixel office, throw fireballs / water balls / snowballs at each other for fun, chat in `#general` or 1-on-1, and play QQ Farm together |
| Source of truth | [ARCHITECTURE.md](../ARCHITECTURE.md) §2–§7, [PLAN.md](../PLAN.md), [Milestone 2a plan](milestone-2a-implementation-plan.md), [QQ Farm plan](qq-farm-plugin-plan.md) |
| New runtime dependencies | None planned |
| Definition of done | `corepack pnpm check`, `lint`, `test`, `format:check`, `test:emulator`, `test:e2e` (including the 8-player emulator suite), `maintainable-check` pass; deployed to `t3-gather-daddc576.web.app`; cloud smoke passes with a saved Google session |

## 1. Staged milestones

| Stage | Scope |
| --- | --- |
| **M2b MVP** (this plan) | Gather-style default skin and office map, React `ui/` shell, `plugins/lobby/` with in-lobby projectile throwing, `plugins/chat/`, QQ Farm wired to Firestore, multi-domain email allowlist, emulator 8-player E2E, cloud deploy + cloud smoke |
| **M3** | Full negative rules suite in `apps/firestore/tests/`, Hosting security headers, `.github/workflows/deploy.yml` |
| **M4** | Second skin "Trainer Town" (original creature-trainer RPG art and names; no third-party characters, sprites, or trademarks) and QQ Farm polish |
| **M5** | Auto-update (new-build detection + reload prompt) and Link to T3 (teammate T3 activity status, real T3 time feeding QQ Farm vouchers; see `poc/t3-bridge/`) |

## 2. Contracts

### 2.1 Session and team (kernel)

- `kernel/ports/session.port.ts`: `SessionPort { me: User; data: DataPort; presence: PresencePort }`. `kernel/firebase/session.service.ts` publishes `Readable<SessionPort | null>`.
- `kernel/types.ts`:
  - `Teammate extends User { online: boolean; location: PresenceLocation | null; isSelf: boolean }`
  - `KernelContext` gains `session: Readable<SessionPort | null>` and `team: Readable<readonly Teammate[]>`.
  - `GameRuntimeContext.teammates` is `Readable<readonly Teammate[]>`.
- `kernel/host/team.directory.ts`: `TeamDirectory` merges `members/*` (Firestore) with the presence roster into a sorted `Teammate[]` (self first, then online, then name).
- `kernel/host/game-runtime.service.ts`: `GameRuntimeService` turns `host.activeGame` + session into a `GameRuntimeContext` (`openRoom` → `DataPort.openGameRoom`, `now` → `presence.now`, `actions.exit/visit/chat/invite/toast`, a fresh `EventBus` per mount as `channel`) and keeps presence in sync (`setLocation({ area: 'game', … })`, `setInGame(true)`; back to lobby on exit).
- `createKernel({ initialSkinId, session })` returns `{ events, host, team, games }`; `ui/` reads only these through `kernel/sdk.ts`.

### 2.2 Shooting for fun (presence channel)

- `shared/constants.ts`: `PROJECTILE_KINDS = ['fire', 'water', 'snow']`; `PROJECTILE_RULES` (range, speed, cooldown).
- `shared/data/presence.dto.ts`: `ProjectileShot { k: ProjectileKind; x: number; y: number; a: number; t: number; n: number }` (tile-unit origin, angle in whole degrees, server-time ms, per-sender sequence).
- `PresencePort.throwProjectile(shot: Omit<ProjectileShot, 't' | 'n'>)` and `watchProjectiles(receive: (uid, shot) => void): Dispose`, backed by RTDB `/fx/{uid}` (one overwritten child per user, validated in `database.rules.tmpl.json`). Paused with `/pos` while hidden or in a game.
- Hits are cosmetic and computed locally by every client from the shot and the avatars it sees. The engine reports `onProjectileHit(entityId, kind)`; the lobby applies the reaction. Reactions: `fire` → scorch flash + hop, `water` → soaked tint, `snow` → frozen tint and, on the victim's own client only, 1 s of blocked movement.

### 2.3 Office map and skin (engine + shared)

- `TileMapSpec` (engine) gains `floors?: Record<char, floorKey>` (`.` = `floor`), `objects?: MapObjectSpec[]` (`{ asset, x, y, w, h, solid }`, footprint in tiles; the image is bottom-aligned and centred on the footprint; y-sorted with avatars), and `zones?: MapZoneSpec[]` (`{ label, x, y, w, h }`, rendered as a soft pill label like "Product team").
- `LobbyTheme` (shared) gains optional `floors`, `wallFace`, `objects`, `portals` (per portal ID), `projectiles` (per kind: `{ asset, impact?, color }`), `avatars` (preset ID → visual), and `zoom`. Every missing item falls back (default skin first, then a drawn placeholder), never changing walkability.
- Gather-style entity chrome: dark rounded name pill with an online dot, a speech bubble showing the latest `#general` line for a few seconds (`KernelEvents['chat:said']`), camera follow.

### 2.4 Art slots (shared by every skin)

All art is original, pixel art, top-down 3/4 view, light from the top-left, transparent background except floors, no text or logos. Base grid 32 px.

| Key | Size (px) | Footprint (tiles) | Notes |
| --- | --- | --- | --- |
| `floor-hall`, `floor-carpet`, `floor-lounge`, `floor-meeting`, `floor-grass` | 32×32 | — | Seamless, opaque |
| `wall`, `wall-face` | 32×32 | — | Wall top and the front face shown above floor |
| `desk-pc`, `desk-plain`, `round-table` | 64×64 | 2×2 | |
| `meeting-table` | 128×64 | 4×2 | |
| `sofa`, `coffee-counter` | 96×64 | 3×2 | |
| `chair`, `armchair`, `plant-small` | 32×32 | 1×1 | Chairs are walkable |
| `plant-tall`, `water-cooler` | 32×64 | 1×1 | Bottom-aligned |
| `bookshelf`, `whiteboard`, `aquarium` | 64×64 | 2×1 | Bottom-aligned |
| `ping-pong` | 64×96 | 2×3 | |
| `tree` | 64×96 | 2×1 | Outdoor |
| `rug` | 96×64 | 3×2 | Walkable, drawn under avatars |
| `window` | 64×32 | 2×1 | Drawn on wall tiles |
| `portal-farm` | 256×64 | 2×2 | 4 frames of 64×64 |
| `avatar-1` … `avatar-8` | 96×192 | 1×1 | Frames 32×48; rows down, left, right, up; columns idle, step A, step B |
| `projectile-fire`, `projectile-water`, `projectile-snow` | 96×24 | — | 4 frames of 24×24 |
| `impact-fire`, `impact-water`, `impact-snow` | 192×48 | — | 4 frames of 48×48 |

### 2.5 UI shell

Thin React 19 `ui/`: `SignInView` (Google button, denied state), a full-bleed `stage` slot, a Gather-style bottom dock (self avatar + name + status, buttons for registered `sidebar` panels such as Chat and People, skin picker, sign out), a collapsible right `sidebar`, `topbar` slot, `modal`, toasts, and the active-game layer (scene `mount` + lazy `overlay`, or panel `View`) with an exit button. `main.tsx` becomes a composition root only.

### 2.6 Rules and allowlist

- `allowlist.local.json` becomes `{ "emails": [...] }` with any domain (the single-domain check is dropped; personal Gmail accounts are expected). Firestore keeps SHA-256 hashes; RTDB compares lowercased emails.
- RTDB gains `/fx/{uid}`. Firestore rules for chat, `userState`, and `gameRooms` already exist from 2a and are tightened in M3.

### 2.7 Tests

- Unit (Vitest): engine map/objects/projectiles, team directory, game runtime, chat helpers, lobby helpers.
- Emulator (Vitest): projectile channel, team directory, game runtime room transactions.
- E2E emulator (Playwright, `e2e/multiplayer/`): 8 browser contexts sign in as 8 Auth-emulator Google users; walk and see each other; throw and see hits; chat in `#general` and DM with unread badges; two players farm in the shared room.
- E2E cloud (`e2e/cloud/`, opt-in): `pnpm e2e:cloud:login <name>` opens a headed Chrome for a manual Google sign-in and saves the session (gitignored); `pnpm test:e2e:cloud` reuses every saved session against `t3-gather-daddc576.web.app`. One account proves connectivity; more accounts on the same computer exercise multiplayer.

## 3. Work packages

| Package | Owner | Depends on |
| --- | --- | --- |
| P0 Contracts + kernel (session port, team directory, game runtime, projectile channel, allowlist, RTDB rules) | lead | — |
| P1 Art: default office skin | Antigravity delegate | §2.4 |
| P2 Engine: office map, objects, zones, name pills, bubbles, projectiles, camera | Claude delegate | §2.3 |
| P3 UI shell + `main.tsx` composition | Claude delegate | P0 |
| P4 Chat plugin | Claude delegate | P0 |
| P5 Lobby plugin + default skin manifest | Claude delegate | P0, P2, P1 |
| P6 QQ Farm integration | Claude delegate | P0, P3 |
| P7 E2E (emulator multiplayer + cloud) and deploy | lead | P3–P6 |
