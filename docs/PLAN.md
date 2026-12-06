# T3 Gather Production Plan

All core proof-of-concept experiments (encrypted shared agent, team presence/chat/invitations, game plugin discovery, QQ Farm async sync, Gomoku turn-based PvP, and Starship campaign) have been validated and archived under [`poc/`](../poc/).

See [docs/ARCHITECTURE.md](ARCHITECTURE.md) for the full Microkernel architecture, security model, and one-stop GitHub Actions CI/CD design.

Current checkpoint (2026-12-07 JST): the initial office/chat/shooting/farming MVP and Pokémon skin are deployed at https://t3-gather-daddc576.web.app. Compact preview dialogs, a horizontal lobby with click movement and three-quarter depth, live read-only T3 activity, and main-only CI/CD are implemented locally. The latest illustrated Farm UI and Gather dropup are integrated and locally verified; feature branches run CI only, with production releases restricted to main. See the [follow-up checkpoint](plans/milestone-2b-mvp-plan.md#5-compact-preview-and-activation-follow-up--2026-12-07-jst).

## Phase 0 — Archive PoCs and Reset Workspace (Completed)

1. Archived previous prototype implementation into [`poc/prototype/`](../poc/prototype/).
2. Reset repository into a clean `apps/client/` (React 19 + TypeScript + Vite + Zustand) + `apps/firestore/` workspace and cleared legacy Firebase cloud data.

## Phase 1 — Core Platform & Feature Delivery Order

Build the production application in this sequence:

1. **Milestone 1 — Minimal Microkernel, Shared Layer, Phaser Game Kit, Theme Resources & Boundary Guard (Completed)** — see [Milestone 1 Implementation Plan](plans/milestone-1-implementation-plan.md)
   - Implemented stateless `shared/` (`types`, `helpers`, asset manifest & lobby theme DTOs/resolver), `kernel/` (`sdk`, `EventBus`, single-owner `PluginHost` on `zustand/vanilla` with rate-limited `toast`), Phaser 4.2.1 Arcade-build `engine/` game kit (`World`, `LocalMotion`/`RemoteMotion`, `AssetLoader`, `PhaserHost`/`mountPhaser`, `DirectionInput`, image-based `AvatarService`, `LobbyScene`, `kit.ts`), data-only theme skins (`plugins/skins/default` + temporary `dev-night` with SVG & PNG assets), temporary browser demo in `main.tsx`, static boundary enforcement (`dependency-cruiser`, ESLint, `mc-check`), Vitest unit tests (`apps/client/tests/`), and Playwright E2E (`apps/client/e2e/`).
2. **Milestone 2a — Firebase Adapters & Local Emulator Wiring (Completed)** — see [Milestone 2a Implementation Plan](plans/milestone-2a-implementation-plan.md)
   - Implemented pure document DTOs (`shared/data/*.dto.ts`) and backend ports (`kernel/ports/*.port.ts`, type re-exported via `kernel/sdk.ts`), Firebase adapters (`kernel/firebase/`: Auth + pre-signOut hooks, lazy Firestore + converters + atomic `gameRooms` `revision + 1`, split `/status` + `/pos` RTDB presence with 5 Hz quantized writes and `.info/serverTimeOffset`, `SessionService`, and `main.tsx` wiring), `@t3-gather/firestore` rules templates + `build-rules.mjs` compiling into gitignored `.generated/`, `firebase.json` emulators, and Vitest `emulator` multi-client sync suite (`corepack pnpm test:emulator`).
3. **Milestone 2b — React UI Entry Point, Default Skin, Launch Lobby & Group/Inbox Chat**
   - Thin React 19 `ui/` (`index.tsx`, `SignInView.tsx`) rendering slots from `pluginHost`.
   - `plugins/lobby/` (custom 2D pixel avatars, 60fps interpolated movement, interactive game portals, teammate directory) + `plugins/skins/default/`.
   - `plugins/chat/` (Team Group Chat `#general` and 1-on-1 Direct Inbox Chat strictly for teammates; no embedded T3 agent).
4. **Milestone 3 — Hardened Security Rules, Emulator Negative Suite & GitHub Actions CI/CD**
   - SHA-256 hashed company Google-email allowlist in Firestore rules + lowercased RTDB rules, DM ID-based rules, atomic game-room `revision + 1`, Hosting security headers (`CSP`, `COOP: same-origin-allow-popups`, `HSTS`), Firebase Emulator negative security/integration suite, and `.github/workflows/deploy.yml`.
5. **Milestone 4 — QQ Farm Mini-Game & Additional UI Skin Plugins**
   - Production QQ Farm experience as a drop-in game plugin (`plugins/games/qq-farm/`): planting, offline growth, harvesting, selling, visiting teammates' farms, stealing, and atomic Firestore transactions.
   - Additional pluggable UI/theme skins (original art & names) decoupled from lobby mechanics.
6. **Milestone 5 — Link to T3 and Auto-Update**
   - Isolated T3 workflow integration (`t3-link`) and automatic update flow for teammates without coupling into teammate chat.
