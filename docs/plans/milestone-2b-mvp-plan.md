# Milestone 2b MVP Plan: Playable Office (Lobby, Shooting, Chat, Farming)

| Field                    | Value                                                                                                                                                                                                                                           |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Status                   | Integrated MVP verified locally; feature CI and main-only production deployment configured                                                                                                                                                      |
| Branch                   | `feat/milestone-2b-mvp`, created from `feat/milestone-2a` @ `f846d49`, with `feat/plugin-qq-farm` merged (`824fcf2`)                                                                                                                            |
| Goal                     | A cloud-deployed MVP where 7–8 allowlisted teammates sign in with Google, walk around a Gather-style pixel office, throw fireballs / water balls / snowballs at each other for fun, chat in `#general` or 1-on-1, and play QQ Farm together     |
| Source of truth          | [ARCHITECTURE.md](../ARCHITECTURE.md) §2–§7, [PLAN.md](../PLAN.md), [Milestone 2a plan](milestone-2a-implementation-plan.md), [QQ Farm plan](qq-farm-plugin-plan.md)                                                                            |
| New runtime dependencies | Optional local T3 helper: `@modelcontextprotocol/sdk@1.32.2`; no added browser runtime dependencies                                                                                                                                             |
| Definition of done       | `corepack pnpm check`, `lint`, `test`, `format:check`, `test:emulator`, `test:e2e` (including the 8-player emulator suite), `maintainable-check` pass; deployed to `t3-gather-daddc576.web.app`; cloud smoke passes with a saved Google session |

## 1. Staged milestones

| Stage                   | Scope                                                                                                                                                                                                                                         |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **M2b MVP** (this plan) | Gather-style default skin and office map, React `ui/` shell, `plugins/lobby/` with in-lobby projectile throwing, `plugins/chat/`, QQ Farm wired to Firestore, multi-domain email allowlist, emulator 8-player E2E, cloud deploy + cloud smoke |
| **M3**                  | Full negative rules suite in `apps/firestore/tests/`, Hosting security headers, `.github/workflows/deploy.yml`                                                                                                                                |
| **M4**                  | Pokémon skin with a Pikachu avatar and Poké Ball farm portal, plus QQ Farm polish                                                                                                                                                             |
| **M5**                  | Auto-update (new-build detection + reload prompt) and Link to T3 (teammate T3 activity status, real T3 time feeding QQ Farm vouchers; see `poc/t3-bridge/`)                                                                                   |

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

- `LobbyLayout` (shared) declares tile rows, portals, floor keys, objects, zones and optional spawn points. `TileMapSpec` aliases this contract. The fallback office is 32×16 with 15 walkable spawn points and a horizontal corridor.
- Objects declare `{ asset, x, y, w, h, solid?, layer?, interaction? }`. The footprint controls collision; `layer: 'world'` enables foot-sorted occlusion even for walkable props, while `layer: 'floor'` keeps rugs below players. The default for solid objects is `world`. Art is bottom-aligned to its footprint.
- Object interactions are data: `seat` approaches an edge and faces the declared direction, `reaction` shows a declared message/effect, and `game` launches a registered game through the host. Click routing avoids walls and solid footprints.
- `LobbyTheme` (shared) gains optional `floors`, `wallFace`, `objects`, `portals` (per portal ID), `projectiles` (per kind: `{ asset, impact?, color }`), `avatars` (preset ID → visual), and `zoom`. Every missing item falls back (default skin first, then a drawn placeholder), never changing walkability.
- Gather-style entity chrome: dark rounded name pill with an online dot, a speech bubble showing the latest `#general` line for a few seconds (`KernelEvents['chat:said']`), camera follow.
- The view uses an orthogonal tile grid with Pokémon-style three-quarter depth: raised wall faces and caps, tall prop sprites, ground shadows, and foot-sorted player occlusion. A skin can set `wallHeight` in tiles and optionally provide its own validated `lobby.layout`; layout changes preserve a walkable player position and cancel current routes.
- Movement is the default pointer mode. Selecting a projectile enables throwing; **Move** or **Escape** returns to walking. Keyboard movement cancels the current click route. Open dialogs block world input.

### 2.4 Art slots (shared by every skin)

All art is original, pixel art, top-down 3/4 view, light from the top-left, transparent background except floors, no text or logos. Base grid 32 px.

| Key                                                                          | Size (px) | Footprint (tiles) | Notes                                                                  |
| ---------------------------------------------------------------------------- | --------- | ----------------- | ---------------------------------------------------------------------- |
| `floor-hall`, `floor-carpet`, `floor-lounge`, `floor-meeting`, `floor-grass` | 32×32     | —                 | Seamless, opaque                                                       |
| `wall`, `wall-face`                                                          | 32×32     | —                 | Wall top and the front face shown above floor                          |
| `desk-pc`, `desk-plain`, `round-table`                                       | 64×64     | 2×2               |                                                                        |
| `meeting-table`                                                              | 128×64    | 4×2               |                                                                        |
| `sofa`, `coffee-counter`                                                     | 96×64     | 3×2               |                                                                        |
| `chair`, `armchair`, `plant-small`                                           | 32×32     | 1×1               | Chairs are walkable                                                    |
| `plant-tall`, `water-cooler`                                                 | 32×64     | 1×1               | Bottom-aligned                                                         |
| `bookshelf`, `whiteboard`, `aquarium`                                        | 64×64     | 2×1               | Bottom-aligned                                                         |
| `ping-pong`                                                                  | 64×96     | 2×3               |                                                                        |
| `tree`                                                                       | 64×96     | 2×1               | Outdoor                                                                |
| `rug`                                                                        | 96×64     | 3×2               | Walkable, drawn under avatars                                          |
| `window`                                                                     | 64×32     | 2×1               | Drawn on wall tiles                                                    |
| `portal-farm`                                                                | 256×64    | 2×2               | 4 frames of 64×64                                                      |
| `avatar-1` … `avatar-8`                                                      | 96×192    | 1×1               | Frames 32×48; rows down, left, right, up; columns idle, step A, step B |
| `projectile-fire`, `projectile-water`, `projectile-snow`                     | 96×24     | —                 | 4 frames of 24×24                                                      |
| `impact-fire`, `impact-water`, `impact-snow`                                 | 192×48    | —                 | 4 frames of 48×48                                                      |

### 2.5 UI shell

Thin React 19 `ui/`: minimal `SignInView`, a full-bleed `stage` slot, a bottom dock, `topbar`, toasts, and the active-game layer with an exit button. Registered panels use centered native dialogs bounded by the preview viewport. **X**, **Escape**, and backdrop close them; keyboard focus stays inside and returns to the opener. Panel dialogs reserve no lobby width. The internal `sidebar` slot API remains compatible for plugins. `main.tsx` is a composition root only.

### 2.6 Rules and allowlist

- `allowlist.local.json` accepts `{ "emails": [...], "domains": [...] }`. Explicit emails and exact domains admit only verified Google accounts; subdomains and lookalike suffixes are rejected. Firestore hashes exact emails; RTDB compares lowercased emails. Production policy stays gitignored. Emulator fixtures are independent of production configuration.
- RTDB gains `/fx/{uid}`. Firestore rules for chat, `userState`, and `gameRooms` already exist from 2a and are tightened in M3.

### 2.7 Tests

- Unit (Vitest): engine map/objects/projectiles, team directory, game runtime, chat helpers, lobby helpers.
- Emulator (Vitest): projectile channel, team directory, game runtime room transactions.
- E2E emulator (Playwright, `e2e/multiplayer/`): 8 browser contexts sign in as 8 Auth-emulator Google users; walk and see each other; throw and see hits; chat in `#general` and DM with unread badges; two players farm in the shared room.
- E2E cloud (`e2e/cloud/`, opt-in): `pnpm e2e:cloud:login <name>` opens a headed Chrome for a manual Google sign-in and saves the session (gitignored); `pnpm test:e2e:cloud` reuses every saved session against `t3-gather-daddc576.web.app`. One account proves connectivity; more accounts on the same computer exercise multiplayer.

## 3. Work packages

| Package                                                                                                       | Owner                | Depends on |
| ------------------------------------------------------------------------------------------------------------- | -------------------- | ---------- |
| P0 Contracts + kernel (session port, team directory, game runtime, projectile channel, allowlist, RTDB rules) | lead                 | —          |
| P1 Art: default office skin                                                                                   | Antigravity delegate | §2.4       |
| P2 Engine: office map, objects, zones, name pills, bubbles, projectiles, camera                               | Claude delegate      | §2.3       |
| P3 UI shell + `main.tsx` composition                                                                          | Claude delegate      | P0         |
| P4 Chat plugin                                                                                                | Claude delegate      | P0         |
| P5 Lobby plugin + default skin manifest                                                                       | Claude delegate      | P0, P2, P1 |
| P6 QQ Farm integration                                                                                        | Claude delegate      | P0, P3     |
| P7 E2E (emulator multiplayer + cloud) and deploy                                                              | lead                 | P3–P6      |

## 4. Delivered checkpoint — 2026-12-07 JST

- Deployed Hosting, Firestore rules/indexes, and RTDB rules to `t3-gather-daddc576` using the production local policy. Final Hosting build: `local-mxc753gl`.
- Implemented office movement, projectile reactions, People/profile tools, group/DM chat, and a shared persistent QQ Farm for the initial 7–8 teammates.
- Added the Pokémon skin, explicit new-build Reload prompt, exact-domain admission, security regression suite, and a GitHub Actions verification/deployment workflow.
- Added the optional local T3 activity helper and opt-in plugin. Teammates receive activity through RTDB; QQ Farm counts observed linked intervals while mounted, including a hidden farm tab. It awards no vouchers for idle browser time.

Verification:

- `corepack pnpm check`, `lint`, `test`, `format:check`, and `build`: pass. Unit suites: 177 client, 14 rules-builder, 10 helper tests.
- `corepack pnpm test:emulator`: 37 security cases and 32 client integration tests pass.
- `corepack pnpm test:e2e`: all 7 browser tests pass, including eight independent Google-emulator accounts, movement, snow hit/freeze, group/DM messages and unread state, farm visits, planting, and reload persistence.
- `corepack pnpm test:e2e:cloud`: the saved real Google session reaches the public office and survives reload. The session remains under gitignored `.state/cloud/`.
- Live browser QA: real Google token refresh, member writes, presence, farm planting, and crop persistence after reload succeeded; the real new-build Reload prompt appeared after deployment and its Reload action loaded the final build.
- `maintainable-check`: zero errors and warnings. Default and Pokémon office screenshots were rendered and inspected under ignored `output/playwright/`.
- The final small loading-label fix was reproduced with a failing farm-session test, then passed the focused suite and production build before its Hosting release.

## 5. Compact preview and activation follow-up — 2026-12-07 JST

- Real T3 OAuth approval succeeded with `orchestration:read`. The opt-in browser test used the real helper with two Gather emulator accounts: activity reached the teammate, QQ Farm earned vouchers after actual elapsed activity, and disconnect cleared the shared flag. Each computer still needs its own local helper and approval. See [setup and rerunnable test](../t3-link.md).
- Main-only production identity and GitHub environment settings are configured and read back. Feature pushes run verification only. A production OIDC token exchange and deployment remain for the next authorized `main` release; this feature branch is not deployed. See [CI/CD evidence](../ci-cd.md).
- Thirteen lobby/auth/UI browser tests pass, including 480×320 and 640×480 dialogs, default click movement, opt-in shooting, and persisted skin changes. The revised default and Pokémon lobby screenshots were inspected. Focus trapping, default shooting, blocked dialog movement and tall-object ordering have failing-before regression evidence.
- The saved real Google session also passed the revised People-dialog/reload smoke against this feature's local frontend connected to production Firebase, without deploying the feature.
- The updated eight-account lobby suite passes movement, teammate location, snow hit/freeze, group chat, private messages and unread state. Eight simultaneous renderers need a 30-second per-player startup allowance; the passing run completed in 1.8 minutes. Farm persistence is a separate two-account browser scenario for the combined UI check.
- The security and client emulator suites pass again (37 and 32 cases). The live local T3-to-farm browser scenario passes in 1.1 minutes.
- Integrated the latest illustrated Farm UI, responsive field layout, English/Traditional Chinese selection and bottom-right Gather dropup. Local acceptance passes: 215 client unit tests, 14 rules-builder tests, 11 helper tests, 13 UI/auth browser tests, a real Google-session build smoke, and a real T3-to-voucher browser check. Typecheck, lint, formatting, production build and the native checker pass (zero errors/warnings). The isolated GitHub CI job runs the complete 15-test browser suite, including the eight-account lobby and two-account persistent Farm scenarios.

- Fixed game navigation dismissing its originating People dialog, with a failing-before regression. Browser modes now use separate Playwright output directories so concurrent cloud/local runs cannot delete each other's traces.
