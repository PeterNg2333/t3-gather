# Implementation Roadmap

> [!NOTE]
> **Status: Planning / Not Yet Finalized**
> Core stack (`pnpm`, Vite + Preact + Tailwind + Zod + Zustand), testing strategy (Vitest integration + Playwright/Electron E2E + binary smoke; no trivial unit tests), and zero-Node.js multi-channel CLI distribution (GitHub Releases + clean install/update/uninstall) are **confirmed**. Overall architecture details and the exact supported feature set remain **open** until finalized below.

## Phase 0 — Architecture, Confirmed Stack & Specification *(In Progress)*
- [x] Establish public repository structure, licensing, and hygiene boundaries
- [x] Confirm monorepo & frontend stack (`pnpm`, Vite + Preact + Tailwind CSS + Zod + Zustand)
- [x] Confirm testing strategy (Vitest integration + Playwright/Electron E2E + binary smoke; no unit-test bloat)
- [x] Confirm zero-Node.js multi-channel CLI distribution (`GitHub Releases`, `channels.json`, `install` / `update` / `uninstall` under `~/.t3-share/`)
- [x] Define initial reference schemas for `share-policy.json`, `context.md`, and `seer-starship` `theme.json`
- [x] **Define the Web core engine, built-in plugin registries, and shared adapter boundaries**
- [ ] **Finalize the first plugin descriptors, service ports, and host bridge contract**
- [ ] **Choose the production backend deployment** (the prototype uses a Node HTTP server)
- [ ] **Finalize v1 supported feature scope** (cabins, mini-games, auth policy, group E2EE UX, locale defaults)

## Phase 1 — T3 Gather Web Shell, Pop-Out Window & Declarative `seer-starship` UI
- [ ] Initialize `pnpm` monorepo (`packages/shared`, `packages/web`, `packages/t3-share`, `tests/`, `scripts/`, `firebase/`)
- [ ] Implement Zod-validated declarative `theme.json` loader + `seer-starship` default preset (`t3-native` & `minimal-light` fallbacks + `postMessage` T3 theme sync)
- [ ] Implement `HostBridge` one-click **Pop-Out Interactive Floating Window** (Document PiP Preact Portal primary + `window.open(..., "popup=yes")` with `BroadcastChannel` connection handoff for T3 Desktop)
- [x] Implement the Web core engine and register the Games cabin, Gomoku, and Lunch Spinner
- [x] Wire both games to a shared room service and a prototype HTTP backend
- [ ] Add Playwright Web + Electron popup E2E tests

## Phase 2 — Backend & Client-Side E2EE (Firebase Spark Proposal)
- [ ] Configure Google OAuth + team access rules (domain lock / allowlist) for RTDB & Firestore with `channels/{stable|beta}` isolation
- [ ] Implement shared WebCrypto (`globalThis.crypto.subtle`) AES-256-GCM Team Passphrase encryption (`keyId` rotation + IndexedDB non-extractable `CryptoKey`)
- [ ] Add Vitest + Firebase Emulator Security Rules integration tests
- [ ] Deploy static web app (`stable` + `beta` Preview Channels) to Firebase Hosting (`$0`)

## Phase 3 — `t3-share` CLI, Automatic 1:1 E2EE & Native ACP v1
- [ ] Implement standalone `t3-share` (`init`, `login`, `check`, `start`, `connect`, `update`, `uninstall`) with `context.md` + `share-policy.json` hard cross-platform guardrails
- [ ] Add individual user loopback OAuth flow via Web `/cli-auth` (zero `serviceAccountKey.json`)
- [ ] Implement outbound-only RTDB `/shareMailbox` relay (`fetch` + SSE) with automatic ECDH P-256 + HKDF-SHA256 + AES-256-GCM (+AAD, replay & rate-limit protection) and strict `outbox` → `inbox` cleanup
- [ ] Support dual caller entrypoints: zero-install Direct Chat inside T3 Gather UI & native T3 `Local ACP command` (`t3-share connect`)
- [ ] Add Vitest integration tests (real temp-dir policy/E2EE round-trip + spawned ACP v1 stdio)

## Phase 4 — Multi-Channel Zero-Node.js Distribution & Onboarding Polish
- [ ] Build cross-platform standalone binaries (`win-x64`, `darwin-arm64`, `darwin-x64`, `linux-x64`) + `SHA256SUMS.txt` on GitHub Releases (`$0`) with binary smoke tests
- [ ] Ship `install.ps1` / `install.sh` + `channels.json` (`stable` / `beta` / `canary`), auto-detect update hint, manual `t3-share update`, and clean `t3-share uninstall`
- [ ] Add `t3.json` optional project actions (manual shortcut launch, never auto-hooked on OS boot) and agent-readable `INSTALL.md`
- [ ] *(Optional `$0`)* Add Homebrew Tap & Scoop Bucket manifests pointing to GitHub Releases

## Phase 5 — Future Upstream T3 Plugin Migration (`pingdotgg/t3code` PR `#40222`)
- [ ] Wrap existing Web App bundle inside a thin `entries.web` T3 plugin via `T3PluginHostBridge` once upstream plugin contracts stabilize, enabling optional in-window cross-thread capsule docking with zero fork
