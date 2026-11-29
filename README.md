# t3-gather

A **zero-fork, zero-LLM-waste team gathering space** (*Gather* + *Together*) for [T3 Code](https://github.com/pingdotgg/t3code) engineering teams (~30 teammates), combining:

1. **Starship Bridge Social Hub** — live presence, Do-Not-Disturb (DND) aware one-click Pings, and a lightweight tea-room chat (designed to complement Slack, not replace it).
2. **Zero-LLM Mini-Games** — fast synchronous games (15×15 Gomoku vs. Bot or teammate, PR Reviewer / Lunch Spinner Wheel) for idle gaps while agents run builds or tests.
3. **Shared `SKILL.md` Catalog** — searchable, tag-filtered, team-curated prompt and skill snippets with one-click copy.
4. **End-to-End Encrypted, Policy-Guarded Agent & Resource Sharing (`t3-share`)** — let teammates ask read-only questions against files or local agents you explicitly authorize via `context.md` and `share-policy.json`, either through zero-install Direct Chat or native **ACP v1 (Agent Client Protocol)** inside their own T3 Code client.

---

## High-Level Architecture (Firebase Deployment Proposal)

```text
+----------------------------------------------------------------------------------+
|                       Teammate Workstation (Office or WFH)                       |
|  Official T3 Code (Zero Fork)                                                    |
|   +-- Built-in Preview (?view=panel) or Pop-Out Floating Window (Doc PiP/Popup)  |
|   |     +-- Static Web App (Seer Starship UI + Declarative theme.json)           |
|   +-- Local ACP Provider (Optional Agent-to-Agent: `t3-share connect`)           |
+-----------------------------------------+----------------------------------------+
                                          | HTTPS / WSS + End-to-End Encryption (AES-256-GCM)
                                          v
+----------------------------------------------------------------------------------+
|                    Serverless Relay & Auth (Firebase Spark $0)                   |
|  * Google OAuth (verified @yourcompany.com domain lock)                          |
|  * Realtime Database (Presence, Pings, E2EE Chat, Games, Ephemeral ACP Mailbox)  |
|  * Cloud Firestore (E2EE Shared SKILL.md Catalog)                                |
+-----------------------------------------+----------------------------------------+
                                          ^ Outbound WSS Only (Zero Open Ports / Zero Tunnels)
                                          |
+-----------------------------------------+----------------------------------------+
|                       Sharer Workstation (`t3-share` CLI)                        |
|  * Individual OAuth session (NO serviceAccountKey.json on desktops)              |
|  * Hard Guardrails: `context.md` + `share-policy.json`                           |
|  * Built-in Deny: `.env*`, `*.key`, `*.pem`, `id_rsa*`, `..`, symlink escapes     |
|  * Read-only default (0 writes, 0 shell, daily quota, Kill Switch, askApproval)  |
+----------------------------------------------------------------------------------+
```

---

## Key Design Highlights

- **Zero-Fork & Non-Invasive**: Runs inside official T3 Code's built-in Preview or in a one-click interactive floating window—without patching T3 Code, installing desktop binaries for chat/game participants, hooking OS startup scripts, or affecting unrelated projects.
- **Serverless Deployment Proposal**: Firebase Spark (`$0`) with outbound-only RTDB mailboxes for office and WFH users. The Web App can also use a shared HTTP adapter for LAN and remote deployments of the same server API.
- **Zero Unwanted LLM Burn**: Presence, pings, tea-room chat, mini-games, and default `readonly-search` resource lookups consume **0 tokens** from anyone's LLM. Only explicit queries routed to an owner-configured ACP backend invoke an agent.
- **Defense-in-Depth + True E2EE**: Verified Google OAuth + strict Firebase Security Rules + client-side AES-256-GCM end-to-end encryption ensure payloads are ciphertext on the wire and in Google's database, while `share-policy.json` enforces deterministic filesystem boundaries locally.
- **Seer-Inspired Starship Theme & Declarative Customization**: Ships with an original starship bridge HUD aesthetic (`seer-starship`) powered by a zero-JS declarative `theme.json` format inspired by T3 Code's theming model.

---

## Run the plugin prototype

The current prototype includes the Games cabin, multiplayer Gomoku, and Lunch Spinner. The architecture above describes the broader product plan.

With Node.js 22.16+ and Corepack:

```powershell
corepack pnpm install
corepack pnpm build
corepack pnpm start
```

Open [http://127.0.0.1:8787](http://127.0.0.1:8787). Pick a game and join a room. Copy the page URL to a second browser session to share the room. Gomoku assigns black and white to the first two players to move. Lunch Spinner shares its latest result with everyone in the room.

For a LAN demo, set `$env:HOST = '0.0.0.0'` before starting and use the host machine's LAN IP in both browsers. The server serves the UI and API on the same origin. The same build can sit behind an HTTPS reverse proxy for remote access in a trusted environment. Room state is held in memory and clears on restart. This prototype has no team sign-in or encrypted sharing.

For development, leave the API running and run `corepack pnpm dev` in a second terminal. The dev server proxies `/api` to `http://127.0.0.1:8787`. Set `GATHER_API_URL` to change that target.

To add a game, implement the `GamePlugin` contract and add it to the list in `packages/web/src/main.tsx`. For a game with shared room state, also register its server-side action handler in `packages/server/rooms.mjs`.

## Documentation Index

| Document | Contents |
| :--- | :--- |
| [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) | Web core engine, built-in plugins, shared adapters for LAN or remote deployments, Pop-Out design, and the proposed Firebase relay and ACP integration |
| [docs/DECISIONS.md](./docs/DECISIONS.md) | Architectural Decision Records (ADR-001 through ADR-007) plus an honest catalog of explicit trade-offs and platform limitations |
| [docs/SECURITY.md](./docs/SECURITY.md) | Threat model, 1:1 ECDH/AES-256-GCM and group passphrase E2EE specs, Firebase OAuth & Security Rules design, and `share-policy.json` hard guardrails |
| [docs/THEMING.md](./docs/THEMING.md) | `seer-starship` visual spec, copyright-clean asset policy, built-in theme presets, and declarative zero-JS `theme.json` schema |
| [docs/ROADMAP.md](./docs/ROADMAP.md) | Phased delivery milestones from core UI/E2EE/relay through future upstream T3 plugin adoption |
| [schemas/](./schemas/) | Ready-to-adapt templates for `share-policy.json`, `context.md`, and `seer-starship.theme.json` |

---

## License

[MIT](./LICENSE)
