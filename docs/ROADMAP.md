# Implementation Roadmap

## Phase 0 — Architecture & Specification (This Commit)
- [x] Establish public repository structure, licensing, and hygiene boundaries
- [x] Finalize ADRs, platform limitations, E2EE protocol, and zero-fork strategy
- [x] Define reference schemas for `share-policy.json`, `context.md`, and `seer-starship` `theme.json`

## Phase 1 — T3 Gather Web Shell, Pop-Out Window & Declarative `seer-starship` UI
- [ ] Implement declarative `theme.json` loader + `seer-starship` default preset (`t3-native` & `minimal-light` fallbacks + `postMessage` T3 theme sync)
- [ ] Add one-click **Pop-Out Interactive Floating Window** (`documentPictureInPicture.requestWindow` primary + `window.open(..., "popup=yes")` fallback for T3 Desktop)
- [ ] Ship responsive 320px–800px tabs: Starship Bridge Presence & DND-aware Ping, Tea-Room Chat, 15×15 Gomoku + Team Wheel, and `SKILL.md` Catalog
- [x] Implement the Web core engine and register the Games cabin, Gomoku, and Lunch Spinner
- [x] Wire both games to a shared room service and a prototype HTTP backend

## Phase 2 — Firebase Spark (`$0`) Backend & Client-Side E2EE
- [ ] Configure Google OAuth + verified `@yourcompany.com` email domain rules for RTDB & Firestore
- [ ] Implement browser WebCrypto AES-256-GCM Team Passphrase encryption for Chat, Pings, and Skills
- [ ] Deploy static web app to Firebase Hosting (`$0`)

## Phase 3 — `t3-share` Relay, Automatic 1:1 E2EE & Native ACP v1
- [ ] Implement standalone `t3-share` (`init`, `check`, `start`, `connect`) with `context.md` + `share-policy.json` hard guardrails
- [ ] Add individual user Firebase OAuth flow (no `serviceAccountKey.json` anywhere)
- [ ] Implement outbound-only RTDB `/shareMailbox` relay with automatic ECDH P-256 + HKDF-SHA256 + AES-256-GCM E2EE and immediate post-answer cleanup
- [ ] Support dual caller entrypoints: zero-install Direct Chat inside T3 Gather UI & native T3 `Local ACP command` (`t3-share connect`)

## Phase 4 — Single-URL Onboarding & Lifecycle Polish
- [ ] Add `t3.json` optional project actions (manual shortcut launch, never auto-hooked on OS boot)
- [ ] Author agent-readable `INSTALL.md` for single-URL team onboarding
- [ ] Add non-blocking CLI startup version check (`checkUpdate`)

## Phase 5 — Future Upstream T3 Plugin Migration (`pingdotgg/t3code` PR `#40222`)
- [ ] Wrap existing Web App bundle inside a thin `entries.web` T3 plugin once upstream plugin contracts stabilize, enabling optional in-window cross-thread capsule docking with zero fork
