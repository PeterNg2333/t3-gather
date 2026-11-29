# System Architecture

This document defines the technical architecture for **t3-gather**, a lightweight collaborative gathering workspace, mini-game hub, shared Skills library, and policy-guarded ACP agent gateway built for ~30-person T3 Code engineering teams.

---

## 1. Core Architectural Principle: Decouple UI, Relay, and Host Execution

Rather than maintaining a fragile fork of T3 Code Desktop or embedding heavy sandboxed extension hosts, the system separates concerns into three cleanly bounded tiers:

1. **Presentation Tier (Static Web App on Firebase Hosting)**:
   - Serves the entire interactive UI (`Presence`, `Chat`, `Mini-Games`, `Skills`, `Direct Agent Call`, `Policy Admin`).
   - Instant propagation: deploying a UI update or adding a new mini-game updates every teammate on refresh—no desktop installer rebuilds.
2. **Coordination & Ephemeral Relay Tier (Firebase Spark `$0`)**:
   - **Firebase Authentication**: Google OAuth strictly restricted to verified corporate emails.
   - **Firebase Realtime Database (RTDB)**: Hosts real-time presence, pings, lightweight chat, synchronized mini-game state, and short-lived encrypted request/response mailboxes (`t3-share` relay).
   - **Cloud Firestore**: Stores encrypted/shared `SKILL.md` cards and upvotes.
3. **Local Host Tier (`t3-share` Standalone CLI — Sharer Workstation Only)**:
   - Required **only** on machines that actively expose local files or local agents to teammates.
   - Runs as a single zero-dependency Node.js CLI (compileable to a standalone binary later), connects **outbound** to Firebase RTDB, enforces `context.md` + `share-policy.json`, and cleans up mailbox entries after answering.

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

---

## 3. UI Hosting & Interactive Floating Window Strategy

### 3.1 Zero-Fork Inside Official T3 Code (`?view=panel`)
Teammates open the hosted web URL directly inside T3 Code's built-in **Browser / Preview** panel (optionally via a project `t3.json` action button or keybinding).

### 3.2 One-Click Interactive Pop-Out Floating Window
Stock T3 Code's built-in Preview Picture-in-Picture (PiP) renders a non-interactive JPEG frame stream (`<img>`) suited only for passive monitoring. To provide a **true interactive floating window** (typing, clicking Ping buttons, playing Gomoku) without modifying T3 Code source code, the **T3 Gather** UI implements a dual-strategy **Pop-Out** action:

```text
User clicks "Pop-Out Floating Window" in T3 Gather Header
  |
  +-- Supports `window.documentPictureInPicture`? (Chrome / Edge Desktop)
  |     +--> Opens an Always-on-Top Document PiP window containing live React DOM
  |          Floats above T3 Code across every thread & workspace switch!
  |
  +-- Inside T3 Code Desktop Preview Webview? (`window.open(..., "popup=yes")`)
        +--> T3 Code's preview `setWindowOpenHandler` explicitly permits `"new-window"`
             dispositions as interactive Electron popup windows!
             Stays open independently while switching threads in the main T3 window.
```

### 3.3 Future Native Integration (`t3code` PR `#40222` Plugin Path)
Upstream T3 Code is experimenting with a unified kernel and local trusted plugin system (`PR #40222`, `entries.web` + UI Slots + `entries.desktop`). Because **t3-gather** keeps 100% of application logic in a framework-agnostic web bundle + `postMessage` theme/badge bridge:
- Today it runs inside official T3 Code with **0 forks**.
- When the upstream plugin API stabilizes, an ultra-thin wrapper in `entries.web` can mount the same URL as an in-window collapsible corner capsule synchronized with T3's active theme tokens.

---

## 4. Serverless Cross-Network Relay (Zero Open Ports, Zero Tunnels)

Opening `127.0.0.1:5176` or even `0.0.0.0:5176` fails across office NATs, WFH home networks, and HTTPS web origins (Mixed Content blocks `https://` pages from calling `http://` LAN IPs). Instead of requiring IT firewall exceptions, Tailscale, or Cloudflare Tunnels:

```text
Caller (Office / Home WFH)                     Firebase RTDB                     Sharer Desktop (`t3-share`)
--------------------------                     -------------                     ---------------------------
                                                                                 [Outbound WSS listener]
1. Reads host E2EE publicKey  <----------- /shareAgents/{ownerUid} <------------ Publishes status + ECDH pubkey
2. Encrypts question locally
   via AES-256-GCM            -----------> /shareMailbox/{ownerUid}/inbox/{id} -> 3. Decrypts & checks policy
                                                                                 4. Enforces allowRead / quota /
                                                                                    optional human approval
                              <----------- /shareMailbox/{ownerUid}/outbox/{id} <- 5. Encrypts reply + citations
6. Decrypts reply & deletes
   both inbox/outbox entries  -----------> [Ephemeral cleanup (auto-delete)]
```

### Why Outbound-Only Mailbox Relay Works Everywhere
- **Zero inbound ports**: The sharer's desktop never opens a listening socket to the internet or LAN.
- **NAT & WFH transparent**: Works identically whether host and caller sit at neighboring desks or work remotely across different ISPs.
- **Zero long-term code storage**: Mailbox entries exist only for seconds during an active round-trip and are immediately deleted by the caller (with a TTL sweep on the host).

---

## 5. Dual Caller Modes for `t3-share`

### Mode A: Simple Direct Chat (0 Install for Colleagues)
- Any authenticated teammate opens **ACP Gateway -> Direct Chat** inside the **T3 Gather** web UI (or clicks a shared `?host=<ownerUid>&code=<6-digit>` deep link).
- Supports typing natural-language questions, clicking allowlisted file pills, viewing file citations, and receiving live policy/quota/approval status feedback—with **zero CLI setup**.

### Mode B: Native T3 Code ACP v1 (`Agent-to-Agent`)
- Teammates who want to treat a colleague's shared agent as a first-class model inside their own T3 Code conversation window configure **Settings -> Providers -> Add provider -> Local ACP command** pointing to `t3-share connect --relay firebase --peer <ownerUid> --code <shareCode>`.
- `t3-share connect` speaks strict **ACP v1 NDJSON over stdio** (`initialize`, `session/new`, `session/prompt`, `session/cancel`, `session/close`) and emits standard `session/update` notifications (`tool_call`, `tool_call_update`, streamed `agent_message_chunk`).
- Reasoning over retrieved read-only context can run purely on the **caller's own T3 thread** (`readonly-search`), keeping the host owner's LLM bill at **$0**.

---

## 6. `t3-share` Host Runtime & Sandboxing

On the sharer's workstation, `t3-share` binds two files from the shared directory:

1. **`context.md`** (Soft Behavior Guardrails): Injected system guidance defining the agent's persona, answer format, and topic scope.
2. **`share-policy.json`** (Hard Deterministic Guardrails): Enforced in code before any data is read or passed to a model:
   - Forces `mode: "read-only"`, `allowWrite: false`, `allowShell: false`.
   - Applies non-overridable built-in deny rules plus `policy.deny` globs.
   - Verifies symlink targets remain inside the workspace root (`realpath` containment).
   - Evaluates `allowedCallers`, per-user daily quotas, concurrency limits, and `askApprovalFor` human-in-the-loop prompts.

Two execution backends are supported:
- **`readonly-search` (Default, 0 Owner LLM Cost)**: Deterministic keyword and path matching over authorized files, returning bounded excerpts + citations + `context.md` framing.
- **`acp-stdio` (Optional Host Agent)**: Spawns a local ACP agent inside an **empty temporary directory** (`cwd = mkdtemp`), provides only pre-filtered `read_only_files` text in the prompt (no workspace filesystem mount), hard-rejects any `session/request_permission`, write, or terminal RPCs from the child process, and enforces strict execution timeouts.

---

## 7. Non-Invasive Lifecycle, Single-URL Onboarding & Updates

- **Manual Launch Only (Zero Pollution)**:
  - **No** automatic OS startup agents (`Task Scheduler` / `launchd`).
  - **No** tampering with unrelated T3 projects or user settings.
  - Teammates open **T3 Gather** manually via a pinned browser bookmark, a project `t3.json` action button (`autoOpenPreview: true` on user trigger), or a dedicated pinned T3 thread.
- **Single-URL Agent-Assisted Onboarding**:
  - Sharing the public Git repository URL alongside an agent-readable `INSTALL.md` and `t3.json` lets a teammate's T3 Agent clone the repo and run `t3-share init` automatically when they want host capabilities.
  - Because T3 Code intentionally prevents external agents from silently altering **Settings -> Providers**, adding a `Local ACP command` requires a single manual paste by the user.
- **Automatic Updates**:
  - **Web UI**: Zero client update mechanism needed—reloading Firebase Hosting delivers the latest release automatically.
  - **`t3-share` CLI**: Performs a lightweight non-blocking version check against upstream `package.json` on startup and alerts the user if a newer tag is available.
