# Architecture Decision Records (ADRs) & Trade-Offs

> [!NOTE]
> **Status: Working Draft (Partially Confirmed)**
> ADRs marked **[Confirmed]** are agreed upon. Entries marked **[Draft / Not Finalized]** and the **Open Questions** section capture active architectural proposals and unfinalized product scope.

This document records **why** each major technical choice was made, what alternatives were rejected, and the explicit platform limitations teams must understand before adopting **t3-gather**.

---

## Architecture Decision Records

### ADR-001: Zero-Fork Compatibility & Non-Invasive Manual Opening *[Draft]*
- **Decision**: Do not fork or binary-patch T3 Code Desktop (`pingdotgg/t3code`) for v1. Keep **T3 Gather** strictly opt-in and manually opened (via Preview panel, Pop-Out window, or `t3.json` action shortcut) with no OS startup hooks.
- **Alternatives Considered**:
  1. Maintaining a custom Electron fork of `t3code` bundled for macOS and Windows.
  2. External floating overlay executables tracking window HWND/accessibility bounds.
- **Rationale**:
  - Maintaining signed desktop installers for 30 developers across macOS and Windows whenever upstream T3 Code releases updates creates severe operational overhead.
  - External OS overlay helpers suffer from desktop sandbox isolation, DPI scaling bugs, macOS Accessibility permission prompts, and antivirus false positives.
  - Manual opening avoids altering any unrelated T3 settings or background services.

---

### ADR-002: Interactive Pop-Out Floating Window via Document PiP + T3 Preview Popup *[Draft]*
- **Decision**: Support both T3's built-in Preview panel (`?view=panel`) and a one-click **Pop-Out Interactive Window** powered by `window.documentPictureInPicture` (Chrome/Edge always-on-top) with automatic fallback to `window.open(..., "popup=yes")` (supported natively inside T3 Desktop's preview webview).
- **Rationale**:
  - T3 Code's native Preview Picture-in-Picture (`Manager.ts`) streams passive JPEG captures at ~12 FPS into a `data:` URL `<img>` element (`alwaysOnTop: true`). Users can watch it, **but cannot click buttons or type inside it**.
  - `window.documentPictureInPicture` in modern Chromium and `"new-window"` popup windows in T3 Desktop's preview handler both unlock full DOM interactivity while surviving main-window thread switches—without modifying T3 Code.

---

### ADR-003: Complementary Scope with Slack (No Media Storage, 0 LLM for Social) *[Draft]*
- **Decision**: Explicitly position **t3-gather** as a lightweight engineering breakroom paired with Slack—never store large screenshots, videos, or arbitrary file uploads, and guarantee 0 LLM calls for presence, pings, chat, mini-games, and Skills.
- **Rationale**:
  - Excluding binary attachments keeps 1 year of active 30-person team text logs, game state, and `SKILL.md` cards under ~100 MB—staying comfortably inside free cloud tiers (`$0/month`).
  - Hard-isolating social/game payloads from T3 Agent sessions guarantees teammates never accidentally burn another colleague's model quota or trigger unintended agent actions via chat messages.

---

### ADR-004: Firebase Spark (`$0`) + Ephemeral RTDB Mailbox Relay *[Draft]*
- **Decision**: Use Google Firebase Spark (`$0`, no credit card required) for Authentication, Hosting, Realtime Database, and Firestore, and route `t3-share` queries through outbound-only RTDB mailboxes (`/shareMailbox`) instead of direct HTTP servers or tunnels.
- **Alternatives Considered**:
  1. Hosting a Node.js + SQLite VM on a VPS / Railway (`$5–$10/mo`).
  2. Requiring IT port-forwarding, Tailscale, or Cloudflare Tunnels on every sharer's laptop.
- **Rationale**:
  - Direct `127.0.0.1` binds only work single-machine; LAN `0.0.0.0` fails for WFH users and violates HTTPS Mixed Content policies in hosted browsers.
  - Outbound-only RTDB relays eliminate port configuration, NAT traversal issues, and tunnel installers across all network topologies while remaining `$0`.
  - Ephemeral deletion immediately after answer delivery minimizes cloud persistence.

---

### ADR-005: Dual-File Share Policy (`context.md` + `share-policy.json`) with Read-Only Default *[Draft]*
- **Decision**: Separate soft behavioral guidance (`context.md`) from deterministic program-enforced boundaries (`share-policy.json`) in `t3-share`, defaulting to zero-LLM `readonly-search` and blocking writes/shells unconditionally.
- **Rationale**:
  - Prompt instructions in `context.md` alone can be bypassed via prompt injection. Only filesystem path containment, immutable secret blacklists, caller allowlists, quotas, and human-in-the-loop approvals (`askApprovalFor` + Kill Switch) hold as hard security guarantees.

---

### ADR-006: End-to-End Encryption (E2EE) Beyond HTTPS *[Draft]*
- **Decision**: Layer client-side AES-256-GCM encryption on top of Firebase TLS/HTTPS for both 1:1 `t3-share` exchanges (automatic ECDH P-256 + HKDF-SHA256 bound with Share Code) and group gathering spaces (optional Team Passphrase via PBKDF2-SHA256).
- **Rationale**:
  - Even with short-lived mailbox relays and strict RTDB Rules, TLS alone exposes plaintext at rest in Firebase infrastructure. WebCrypto / Node `crypto` AES-256-GCM makes cloud payloads opaque ciphertext without running any dedicated E2EE server.

---

### ADR-007: Seer-Inspired Starship UI + Zero-JS Declarative `theme.json` *[Draft]*
- **Decision**: Ship an original starship-bridge aesthetic (`seer-starship`) as the default UI, configured through a strict zero-JavaScript declarative JSON theme file modeled after T3 Code themes.
- **Rationale**:
  - A compact sci-fi bridge HUD naturally fits narrow 320px–420px floating/sidebar panels while making waiting for long builds feel playful and cohesive.
  - Restricting user-shared themes to declarative tokens, layout flags, and sanitized CSS (zero executable JS, blocking `@import` and external `url(...)`) eliminates XSS and CSS data-exfiltration risk when teammates share custom themes—paralleling the declarative safety philosophy proposed in upstream T3 themes.

---

### ADR-008: Tech Stack (`pnpm`, Vite, Preact, Tailwind, Zod, Zustand) & Pragmatic Testing *[Confirmed]*
- **Decision**:
  - Use **`pnpm`** workspaces for monorepo management.
  - Build the web frontend with **Vite + Preact + Tailwind CSS + Zod + Zustand** (`zustand/vanilla` slices + lightweight Preact hook).
  - Test exclusively with **Vitest** (integration / smoke) and **Playwright + Electron E2E**—**no trivial unit tests** written just for coverage.
- **Rationale**:
  - Preact + Tailwind yields a tiny static bundle ideal for instant loads inside narrow 320px Preview and Pop-Out windows.
  - Zod provides a single source of truth for runtime validation and TypeScript types across `theme.json`, `share-policy.json`, E2EE envelopes, and ACP JSON-RPC payloads.
  - `zustand/vanilla` stores share state cleanly across Document PiP portals and can be exercised headlessly in integration tests.
  - Focusing test effort on real boundaries (E2EE + filesystem guardrails, spawned ACP stdio, Firebase Rules emulator, dual-window Web + Electron popup E2E, compiled binary smoke) catches real integration regressions without wasting time maintaining brittle unit tests.

---

### ADR-009: Zero-Node.js Multi-Channel CLI Distribution via GitHub Releases *[Confirmed]*
- **Decision**:
  - Distribute `t3-share` as **zero-Node.js standalone executables** (`win-x64`, `darwin-arm64`, `darwin-x64`, `linux-x64`) hosted on **GitHub Releases (`$0`)** with `SHA256SUMS.txt` verification, paired with short-URL one-liner installers (`install.ps1` / `install.sh`) and a `channels.json` manifest (`stable` / `beta` / `canary`).
  - Prioritize a frictionless, clean user-space lifecycle under `~/.t3-share/` (no admin privileges): one-line **install**, non-blocking **auto-detect update hint + manual `t3-share update [--channel ...]`**, and clean **`t3-share uninstall`** (restoring user `PATH` and removing credentials/binaries).
  - Treat Homebrew Tap (macOS/Linux) and Scoop Bucket (Windows) as `$0` optional future channels rather than v1 prerequisites.
- **Rationale**:
  - Teammates do not necessarily have Node.js installed; standalone binaries eliminate runtime setup completely.
  - Hosting binaries on GitHub Releases (`$0` unlimited bandwidth for public repos) while serving only tiny scripts/manifests (<10 KB) on Firebase Hosting avoids exhausting Firebase Spark's 10 GB/month egress quota.
  - Keeping `packages/shared` and `packages/t3-share` free of native `.node` addons and Firebase Client SDK dependencies ensures clean standalone compilation (e.g., via `bun build --compile`) while developing in `pnpm` + TypeScript.

---

### ADR-010: Web Core Engine with Built-in Plugins and Shared Adapters
- **Decision**: Use static cabin and game registries. The Web core owns plugin lookup and shared session, room, and connection lifecycles. Plugins own feature UI and behavior, and receive the shared services they use. Startup selects the service adapters and `HostBridge`. One HTTP adapter supports both LAN and remote deployments when they expose the same API.
- **Rationale**: The shell uses the registry to display new features, while backend selection happens once at startup. Features can share a room service and its underlying adapter without each setting up a connection.
- **`t3-share`**: The CLI owns its execution and policy checks. A relay driver handles delivery, and the core authorizes requests before invoking any selected runtime.

---

## Explicit Trade-Offs & Known Limitations

Review this checklist before team rollout so expectations match platform realities:

1. **In-Window Floating Across Threads (Zero-Fork Limitation)**:
   - While inside official T3 Code with zero modifications, the Preview panel is bound per-thread; switching threads hides the Preview panel.
   - **Mitigation**: Use the one-click **Pop-Out Floating Window** button (always-on-top Document PiP in Chrome/Edge, or standalone interactive popup window in T3 Desktop), OR migrate to an `entries.web` plugin once upstream `pingdotgg/t3code` PR `#40222` lands.
2. **Sharer Side Always Requires Running Local `t3-share`**:
   - Colleagues asking simple questions need **0 installation**, **but anyone sharing local files or a local agent must run standalone `t3-share` on their workstation**. Web browsers cannot read local files directly.
3. **Unsigned Standalone Binaries (SmartScreen / Gatekeeper)**:
   - Without paid Windows EV Code Signing or Apple Developer notarization certificates, Windows SmartScreen may show an "Unknown publisher" warning on first run, and manually browser-downloaded macOS binaries may require clearing `com.apple.quarantine` (terminal `curl | sh` avoids browser quarantine).
4. **Agent Onboarding Cannot Auto-Register `Local ACP command`**:
   - Giving a colleague a single repo URL (`INSTALL.md` + `t3.json`) lets their T3 Agent clone and initialize `t3-share`, **but T3 Code intentionally prevents agents from modifying Provider settings silently**. Colleagues who want Agent-to-Agent ACP must paste the CLI command once into **Settings -> Providers**.
5. **No Auto-Open on T3 App Restart (Zero-Fork Limitation)**:
   - Upstream `t3.json` (`autoOpenPreview: true`) fires only when a user invokes a project action—there is no `onAppStart` lifecycle hook in stock T3 Code v0.1.13. Users trigger T3 Gather manually via shortcut or a pinned thread.
6. **E2EE Usability & Metadata Realities**:
   - **Metadata**: Firebase still observes presence UIDs, timestamps, and encrypted blob sizes—only message bodies, Skills text, questions, and code/doc excerpts are encrypted.
   - **No Passphrase Recovery**: In group E2EE mode, losing the shared Team Passphrase makes historical encrypted messages unrecoverable by design. Offboarding a departed employee with historical passphrase knowledge requires rotating the Team Passphrase.
   - **Screenshots / Clipboard**: Client-side E2EE protects data in transit and at rest in Firebase; it cannot stop an authorized teammate from copying visible text on their own screen.
7. **Firebase Spark (`$0`) Ceiling**:
   - Caps at **100 concurrent RTDB connections** (mitigated via Document PiP shared socket, `BroadcastChannel` `goOffline()` handoff for `window.open` popups, and on-demand short connections for `t3-share connect`), **1 GB RTDB storage**, and **10 GB/month RTDB download** (mitigated via `limitToLast`, payload size rules, and hosting CLI binaries on GitHub Releases). No automatic billing ever occurs on Spark.
8. **Original Visual Assets Only**:
   - The `seer-starship` theme ships original CSS gradients, geometric frames, and vector iconography—never copyrighted third-party sprites or logos—while allowing users to supply their own local artwork via declarative `theme.json`.

---

## Open / Unfinalized Items

The following decisions remain open and will be finalized before locking v1 implementation scope:
- **Final Supported Feature Set**: Which cabins, mini-games, and `t3-share` capabilities are in v1 vs deferred.
- **Extension Contracts & Deployment**: Finalize plugin descriptors, service ports, and the `HostBridge` API during implementation. Choose the initial backend deployment.
- **Repo Visibility & Config Injection**: Public repo + dynamic `runtime-config.json` from deployment host vs private internal repo (which affects GitHub Releases unauthenticated download).
- **Auth & Access Policy**: Strict single corporate domain vs multi-domain + explicit allowlist (for contractors/interns), and personal Firebase project vs company Google Workspace Internal OAuth.
- **Group E2EE UX & Default Locale**: Mandatory vs optional group passphrase, `#key=...` one-click invite link flow, and default UI language (zh-TW / EN toggle).
