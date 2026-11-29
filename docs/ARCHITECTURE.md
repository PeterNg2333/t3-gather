# System Architecture

> [!NOTE]
> **Status: Working Draft (Not Finalized)**
> Core tooling, frontend stack, testing strategy, and CLI distribution direction are confirmed (see [DECISIONS.md](./DECISIONS.md)). The Web App uses a small core engine and built-in plugins. The exact contracts, backend deployment, and feature set remain open before implementation.

This document defines the working technical architecture for **t3-gather**, a lightweight collaborative gathering workspace, mini-game hub, shared Skills library, and policy-guarded ACP agent gateway built for ~30-person T3 Code engineering teams.

---

## 1. Core Architectural Principle: Decouple UI, Relay, and Host Execution

Rather than maintaining a fragile fork of T3 Code Desktop or embedding heavy sandboxed extension hosts, the system separates concerns into three cleanly bounded tiers inside a **`pnpm` monorepo**:

1. **Presentation Tier (Static Web App on Firebase Hosting)**:
   - Built with **Vite + Preact + Tailwind CSS + Zod + Zustand** for minimal bundle size and fast startup inside narrow floating/preview panels.
   - Serves the interactive UI (tentative feature scope: `Presence`, `Chat`, `Mini-Games`, `Skills`, `Direct Agent Call`, `Policy Admin` — *feature scope not yet finalized*).
   - Instant propagation: deploying a UI update or adding a new module updates every teammate on refresh—no desktop installer rebuilds.
2. **Coordination & Ephemeral Relay Tier (Firebase Spark `$0`)**:
   - **Firebase Authentication**: Google OAuth restricted to team accounts (domain lock + optional allowlist — *exact policy TBD*).
   - **Firebase Realtime Database (RTDB)**: Hosts real-time presence, pings, bounded lightweight chat, synchronized mini-game state, and short-lived encrypted request/response mailboxes (`t3-share` relay), partitioned by release channel namespace (e.g., `/channels/stable/...` vs `/channels/beta/...`).
   - **Cloud Firestore**: Stores encrypted/shared `SKILL.md` cards and upvotes.
3. **Local Host Tier (`t3-share` Standalone Binary — Sharer / ACP Workstation Only)**:
   - Required **only** on machines that actively expose local files/agents (`t3-share start`) or connect via native T3 ACP (`t3-share connect`).
   - Developed in TypeScript inside the `pnpm` workspace and compiled into **zero-Node.js standalone executables** distributed via **GitHub Releases (`$0`)**, so teammates without Node.js can install, update, and uninstall cleanly.
   - Connects **outbound** via lightweight `fetch` + SSE (no heavy Firebase Client SDK bundled into the CLI), enforces `context.md` + `share-policy.json`, and cleans up mailbox entries after answering.

---

## 2. Core Engine, Plugins, and Adapters

The Web App starts with a small core engine and a list of built-in plugins. Startup selects the backend adapter and registers the plugins. The engine creates the shared room service, and the shell and Games cabin use the registries for navigation.

| Owner | Responsibility |
| --- | --- |
| Web core engine | Register and look up cabins and games, reject duplicate IDs within each registry, and create the shared room service. The service polls while a game view subscribes. |
| Cabin plugin | Provide a top-level view such as Chat, Skills, or Games. Own its UI, feature state, and feature-specific behavior. |
| Game plugin | Provide an ID, label, view, and game rules. Local games manage their own state. Multiplayer games use the shared room service and define their own state and actions. |
| Backend adapter | Implement a port used by a shared service. Translate backend calls and data into the shapes the app uses. |
| `HostBridge` (planned) | Open the app surface in a browser or T3 Preview, with upstream T3 plugin integration as a future host option. |

### 2.1 How a game uses the engine

The registry is a static list in v1. The core uses each game's ID and label for navigation. The first implementation passes the shared room service to game views.

```ts
// Web App startup
const engine = createGatherEngine({
  cabins: [gamesCabin],
  games: [gomokuGame, lunchSpinnerGame],
  roomStore: createHttpRoomStore(),
  player,
})

// Games cabin
const game = engine.games.get(selectedGameId)
// Mount game.View with roomId and engine.rooms.
```

When a player opens Gomoku, the Games cabin looks it up by ID through the engine and mounts its view. The view subscribes to the room through the shared room service and stops polling when it unmounts. The service calls the configured adapter to exchange room data. Gomoku owns the rules for legal moves and win detection. An unregistered game ID prompts the user to select a game.

Lunch Spinner uses the same registry and room service to share its latest draw. The prototype server validates actions and stores room state with a revision counter in memory. Both games poll through the same HTTP adapter. Use domain-sliced `zustand/vanilla` stores for state that must also be available to a future Document PiP view.

### 2.2 Sharing adapters across plugins

Plugins and adapters work together through shared services. Gomoku and Lunch Spinner receive the same room service and use the adapter instance created at startup. Each view subscribes only to its own game and room.

- **LAN and remote server:** Deploy the same server in either location. It serves the Web App and its API on the same origin, so the browser uses the same HTTP adapter at either server URL. Players in a shared room connect to the same backend deployment and room namespace.
- **Direct Firebase backend:** If the app connects to Firebase directly, implement the same room port with a Firebase adapter. The Firebase-specific topology and relay in this document are a deployment proposal.
- **Local demo:** An in-memory or browser-local adapter is useful for offline UI demos and selected tests. It is optional. A LAN deployment provides actual cross-device multiplayer tests.

### 2.3 `t3-share` execution and shared contracts

`t3-share` owns a separate execution core. Its relay driver receives the request, the core validates it and applies caller, policy, and resource checks, and only then invokes the configured runtime (`readonly-search` or optional `acp-stdio`). The relay driver returns the result. Runtime selection cannot skip the core checks.

`packages/shared` holds cross-process Zod schemas (including theme, policy, runtime config, release channels, encrypted envelopes, and ACP messages) and WebCrypto E2EE primitives. Web plugin contracts live in the Web App.

```text
t3-gather/                          # Proposed pnpm Monorepo Layout (Draft)
├── pnpm-workspace.yaml
├── packages/
│   ├── shared/                     # Zod schemas, WebCrypto E2EE, policy core, adapter interfaces
│   ├── web/                        # Vite + Preact + Tailwind + Zustand static web app
│   ├── server/                     # Prototype HTTP server and in-memory game rooms
│   └── t3-share/                   # CLI (init / login / check / start / connect / update / uninstall)
├── tests/                          # Vitest integration + Playwright/Electron E2E + binary smoke
├── scripts/                        # Binary builds (SHA256SUMS), install.sh, install.ps1
├── firebase/                       # database.rules.json, firestore.rules, firebase.json
├── docs/
└── schemas/
```

---

## 3. UI Hosting & Interactive Floating Window Strategy

### 3.1 Zero-Fork Inside Official T3 Code (`?view=panel`)
Teammates open the hosted web URL directly inside T3 Code's built-in **Browser / Preview** panel (optionally via a project `t3.json` action button or keybinding).

### 3.2 One-Click Interactive Pop-Out Floating Window & Connection Budget
Stock T3 Code's built-in Preview Picture-in-Picture (PiP) renders a non-interactive JPEG frame stream (`<img>`) suited only for passive monitoring. To provide a **true interactive floating window** (typing, clicking Ping buttons, playing games) without modifying T3 Code source code, the **T3 Gather** UI implements a dual-strategy **Pop-Out** action while staying well under Firebase Spark's **100 concurrent RTDB connections** ceiling:

```text
User clicks "Pop-Out Floating Window" in T3 Gather Header
  |
  +-- Supports `window.documentPictureInPicture`? (Chrome / Edge Desktop)
  |     +--> Opens an Always-on-Top Document PiP window mounted via Preact Portal
  |          Copies stylesheets/CSS variables; shares live Zustand stores & single RTDB socket!
  |
  +-- Inside T3 Code Desktop Preview Webview? (`window.open(..., "popup=yes")`)
        +--> T3 Code's preview `setWindowOpenHandler` explicitly permits `"new-window"`
             dispositions as interactive Electron popup windows!
             Coordinates via BroadcastChannel: main panel calls `goOffline()` while popup
             owns the single RTDB connection (and resumes on popup close).
```

### 3.3 Future Native Integration (`t3code` PR `#40222` Plugin Path)
Upstream T3 Code is experimenting with a unified kernel and local trusted plugin system (`PR #40222`, `entries.web` + UI Slots + `entries.desktop`). Because **t3-gather** isolates host interaction behind `HostBridge` and keeps 100% of application logic in a static web bundle:
- Today it runs inside official T3 Code with **0 forks**.
- When the upstream plugin API stabilizes, an ultra-thin wrapper in `entries.web` can mount the same URL as an in-window collapsible corner capsule synchronized with T3's active theme tokens.

---

## 4. Serverless Cross-Network Relay (Zero Open Ports, Zero Tunnels)

Opening `127.0.0.1:5176` or even `0.0.0.0:5176` fails across office NATs, WFH home networks, and HTTPS web origins (Mixed Content blocks `https://` pages from calling `http://` LAN IPs). Instead of requiring IT firewall exceptions, Tailscale, or Cloudflare Tunnels:

```text
Caller (Office / Home WFH)                     Firebase RTDB                     Sharer Desktop (`t3-share`)
--------------------------                     -------------                     ---------------------------
                                                                                 [Outbound WSS/SSE listener]
1. Reads host E2EE publicKey  <----------- /shareAgents/{ownerUid} <------------ Publishes status + ECDH pubkey
                                                                                 + 30s heartbeat timestamp
2. Encrypts question locally
   via AES-256-GCM (+AAD)     -----------> /shareMailbox/{ownerUid}/inbox/{id} -> 3. Decrypts, checks replay/rate-limit
                                                                                 4. Enforces allowRead / quota /
                                                                                    optional human approval
                              <----------- /shareMailbox/{ownerUid}/outbox/{id} <- 5. Encrypts reply + citations
6. Decrypts reply & deletes
   outbox first, then inbox   -----------> [Ephemeral cleanup (auto-delete)]
```

### Why Outbound-Only Mailbox Relay Works Everywhere
- **Zero inbound ports**: The sharer's desktop never opens a listening socket to the internet or LAN.
- **NAT & WFH transparent**: Works identically whether host and caller sit at neighboring desks or work remotely across different ISPs.
- **Connection efficiency**: `t3-share connect` (caller CLI) uses short-lived on-demand requests instead of holding persistent sockets; chat queries enforce `limitToLast(50)` and RTDB payload size validation to protect Spark's 10 GB/month download quota.
- **Zero long-term code storage**: Mailbox entries exist only for seconds during an active round-trip and are immediately deleted by the caller (outbox first, then inbox, with a host TTL sweep fallback).

---

## 5. Dual Caller Modes for `t3-share`

### Mode A: Simple Direct Chat (0 Install for Colleagues)
- Any authenticated teammate opens **Portal -> Direct Chat** inside the **T3 Gather** web UI (or clicks a shared `#host=<ownerUid>&code=<shareCode>` Hash Fragment deep link—using `#` so the Share Code never reaches HTTP server logs).
- Supports typing natural-language questions, clicking allowlisted file pills, viewing file citations, and receiving live policy/quota/approval status feedback—with **zero CLI setup**.

### Mode B: Native T3 Code ACP v1 (`Agent-to-Agent`)
- Teammates who want to treat a colleague's shared agent as a first-class model inside their own T3 Code conversation window configure **Settings -> Providers -> Add provider -> Local ACP command** pointing to `t3-share connect --relay firebase --peer <ownerUid> --code <shareCode>`.
- `t3-share connect` speaks strict **ACP v1 NDJSON over stdio** (`initialize`, `session/new`, `session/prompt`, `session/cancel`, `session/close`) and emits standard `session/update` notifications (`tool_call`, `tool_call_update`, streamed `agent_message_chunk`). All diagnostics and update notices write exclusively to `stderr` so `stdout` remains pure NDJSON.
- Reasoning over retrieved read-only context can run purely on the **caller's own T3 thread** (`readonly-search`), keeping the host owner's LLM bill at **$0**.

---

## 6. `t3-share` Host Runtime & Sandboxing

On the sharer's workstation, `t3-share` binds two files from the shared directory:

1. **`context.md`** (Soft Behavior Guardrails): Injected system guidance defining the agent's persona, answer format, and topic scope.
2. **`share-policy.json`** (Hard Deterministic Guardrails): Validated by Zod and enforced in code before any data is read or passed to a model:
   - Forces `mode: "read-only"`, `allowWrite: false`, `allowShell: false`.
   - Applies non-overridable, POSIX-normalized, case-insensitive built-in secret deny rules plus `policy.deny` globs.
   - Verifies symlink and Windows junction targets remain inside the workspace root (`fs.realpathSync.native` containment).
   - Evaluates `allowedCallers`, per-user daily quotas, concurrency limits, decryption-failure rate limits, and `askApprovalFor` human-in-the-loop prompts.

Execution runtimes (extensible via `ShareRuntime` registry):
- **`readonly-search` (Default, 0 Owner LLM Cost)**: Deterministic file-path ranking + Markdown section chunking + lightweight BM25 search over authorized files, returning bounded excerpts + citations + `context.md` framing.
- **`acp-stdio` (Optional, Disabled by Default)**: Spawns a local ACP agent inside an **empty temporary directory** (`cwd = mkdtemp`) with an allowlisted environment (`env`), provides only pre-filtered `read_only_files` text in the prompt, hard-rejects any `session/request_permission`, write, or terminal RPCs, and enforces strict execution timeouts. *(Note: external CLIs with built-in file tools may not route every read through ACP RPCs; high-sensitivity workspaces should stick to `readonly-search`.)*

---

## 7. Zero-Node.js Multi-Channel Distribution & Lifecycle *(Confirmed Direction)*

Colleagues do **not** need Node.js installed to install, update, or remove `t3-share`.

### 7.1 Zero-Cost Hosting Split (`$0`)
- **Standalone Binaries & Checksums (`t3-share-win-x64.exe`, `t3-share-darwin-arm64`, `t3-share-darwin-x64`, `t3-share-linux-x64`, `SHA256SUMS.txt`)**: Hosted on **GitHub Releases (`$0`)** (no bandwidth cap on public repos, avoiding Firebase Hosting's 10 GB/month egress quota).
- **Short Entrypoints (`install.sh`, `install.ps1`, `channels.json`)**: Tiny static files (<10 KB total) hosted on **Firebase Hosting (`$0`)** (and mirrored on GitHub Releases) for short, memorable install commands.
- **Release Channels (`stable` / `beta` / `canary`)**:
  - Web UI leverages Firebase Hosting Preview Channels (`$0`) with isolated RTDB/Firestore channel namespaces.
  - CLI reads `channels.json` to resolve the subscribed channel's version and GitHub Release download URL.
- **Optional Package Managers (`$0`)**: Homebrew Tap (macOS/Linux) and Scoop Bucket (Windows) are free GitHub repos pointing to the same GitHub Release binaries and can be added later without architectural changes.

### 7.2 Clean Install / Update / Uninstall Lifecycle
All CLI files live strictly under a single user-owned directory (`~/.t3-share/` on macOS/Linux, `%USERPROFILE%\.t3-share\` on Windows) with **no admin privileges and no OS startup hooks**:
- **Install** (defaults to `stable`, overridable via channel flag/env):
  - Windows: `irm https://<host>/install.ps1 | iex`
  - macOS / Linux: `curl -fsSL https://<host>/install.sh | sh`
  - Detects OS/Arch, verifies `SHA256SUMS.txt`, installs binary to `~/.t3-share/bin/`, and updates user-level `PATH` using clean markers (`# >>> t3-share >>>`).
- **Update** (auto-detect hint + explicit manual update):
  - Interactive CLI commands check `channels.json` asynchronously (cached locally for 12h) and print a non-intrusive update hint when a newer version is available on the subscribed channel.
  - Manual `t3-share update` (or `t3-share update --channel beta|stable`) verifies SHA-256 and atomically replaces the executable (on Windows, renames the running `.exe` to `.exe.old` before writing the new binary and cleans `.old` on next launch).
- **Uninstall** (zero leftover footprint):
  - `t3-share uninstall` (plus `--uninstall` fallback in `install.sh` / `install.ps1`) clears local OAuth credentials, strips the user-level `PATH` entry, and deletes `~/.t3-share/` while leaving user-authored project `context.md` / `share-policy.json` untouched.

### 7.3 Non-Invasive Opening & Onboarding
- **Manual Launch Only (Zero Pollution)**: No OS boot scripts (`Task Scheduler` / `launchd`), and no silent mutation of unrelated T3 projects.
- **Single-URL Onboarding**: Sharing the public Git repository URL (`INSTALL.md` + `t3.json`) lets teammates or their T3 Agent initialize `t3-share` easily; registering a `Local ACP command` in **Settings -> Providers** remains a single explicit manual paste per T3 Code's security model.

---

## 8. Testing Strategy *(Confirmed Direction)*

Testing focuses strictly on **real boundaries and end-to-end user journeys**—no trivial unit tests for test coverage's sake:
- **Vitest Integration Tests**: Real temp-workspace `t3-share` policy/symlink/blacklist/BM25/E2EE round-trips, real spawned `t3-share connect` ACP v1 `stdio` NDJSON round-trips, and Firebase Emulator Security Rules verification.
- **Playwright + Electron E2E Tests**: Multi-window web journeys (E2EE unlock, theming, presence/ping, chat, games, skills) plus a lightweight Electron harness mimicking T3 Desktop's `setWindowOpenHandler` popup flow and `BroadcastChannel` connection handoff.
- **Binary Smoke Tests**: Executing compiled standalone binaries (`--version`, `init`, `check`, `uninstall`) in clean CI environments without Node.js.
