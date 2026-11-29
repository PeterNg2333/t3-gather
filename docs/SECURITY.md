# Security & End-to-End Encryption Model

> [!NOTE]
> **Status: Working Draft (Not Finalized)**
> Security design principles and implementation hardening requirements are drafted here; exact auth policy (single domain vs allowlist) and group E2EE UX defaults remain open.

**t3-gather** uses a **Defense-in-Depth** model assuming that browsers are untrusted clients, LLM prompts can contain adversarial instructions, and even the cloud relay provider should never hold plaintext secrets or project excerpts.

---

## 1. Threat Boundaries Overview

| Threat Vector | Primary Mitigation | Enforcement Layer |
| :--- | :--- | :--- |
| Unauthorized external users | Google OAuth + verified corporate email domain lock (and optional allowlist) | Firebase Auth & Server Security Rules |
| Teammate snooping on 1:1 agent answers | Per-pair mailbox read rules (`uid === ownerUid \|\| uid === callerUid`) + immediate deletion | Firebase RTDB Security Rules |
| Cloud provider / DB admin reading payloads | **Client-side AES-256-GCM E2EE** (1:1 automatic ECDH + group Team Passphrase) | Shared WebCrypto (`globalThis.crypto.subtle`) |
| Teammate spoofing another colleague's identity | RTDB rule enforces `newData.child('callerUid').val() === auth.uid` + AES-GCM AAD binding | Firebase RTDB Server Rules + E2EE AAD |
| Online Share Code brute-forcing / Replay attacks | 8-char alphanumeric Share Code + decryption-failure rate limit/lockout + `±120s` timestamp & nonce tracking | `t3-share` Host Policy Engine |
| Prompt injection reading `.env` / SSH keys | Non-overridable case-insensitive built-in deny rules + POSIX-normalized `share-policy.json` whitelist + `realpathSync.native` check | `t3-share` Host Policy Engine |
| Runaway token bills on sharer's account | Read-only zero-LLM `readonly-search` default + `allowWrite: false` + `allowShell: false` + daily quota cap | `t3-share` Policy & Quota Tracker |
| Sensitive file disclosure | `askApprovalFor` globs block response until owner clicks **Allow Once** in UI + global **Kill Switch** | `t3-share` Host Broker |
| Compromised Admin SDK key leak on desktops | **Zero `serviceAccountKey.json` files deployed.** Desktop hosts sign in strictly as individual OAuth users via loopback callback | OAuth Per-User Credential Model |
| Theme / Markdown XSS & CSS data exfiltration | Zod theme validation blocking `@import` & external `url(...)`; raw HTML disabled in Chat & Skills rendering | Web Frontend Sanitization |

---

## 2. End-to-End Encryption (E2EE) Specification

HTTPS/TLS protects packets between clients and Firebase, **not** data sitting inside Firebase storage or inspected by server-side operators. E2EE closes that gap using standard **WebCrypto (`globalThis.crypto.subtle`)** shared identically across modern browsers and Node 20+ / standalone CLI runtimes inside `packages/shared`.

### 2.1 Mode 1: 1:1 `t3-share` Agent & File Queries (Automatic Key Exchange — Zero Passphrase)

Colleagues **do not** need to configure keys or remember passwords to ask a teammate's `t3-share` host a question:

1. **Host Ephemeral Keypair Startup**:
   - When `t3-share start` runs, it generates an **ECDH P-256** keypair in memory (`hostPriv` stays strictly in local RAM; `hostPub` JWK/SPKI is published to `/shareAgents/{ownerUid}`).
2. **Caller Request Derivation**:
   - The caller (T3 Gather Browser UI or `t3-share connect` CLI) generates a single-use ephemeral **ECDH P-256** keypair `(reqPriv, reqPub)`.
   - Both sides share an **8-character alphanumeric Share Code** (excluding visually ambiguous chars such as `0/O/1/I`) out-of-band or via a **Hash Fragment** deep link (`#host=<ownerUid>&code=<shareCode>`, never query params so it never enters HTTP server logs).
   - Caller computes `sharedSecret = ECDH(reqPriv, hostPub)`, then derives a 256-bit AES key via **HKDF-SHA256** binding both public keys, `ownerUid`, `callerUid`, `reqId`, and `shareCode`—preventing silent key substitution without knowing the Share Code.
3. **Request Encryption & Submission**:
   - Caller encrypts JSON payload `{ question, requestedPaths, ts, nonce }` with **AES-256-GCM** (random 96-bit IV + **AAD** binding `{ ownerUid, callerUid, reqId }`) and writes `{ callerUid, reqPub, iv, ciphertext }` to `/shareMailbox/{ownerUid}/inbox/{reqId}`.
4. **Host Verification, Decryption & Response Encryption**:
   - Host enforces a **decryption-failure rate limit / temporary lockout** per `callerUid` to block online Share Code guessing.
   - Host derives the identical AES key via `ECDH(hostPriv, reqPub)` + HKDF-SHA256 + `shareCode`, verifies the GCM tag & AAD, rejects replayed `nonce` values or `ts` outside `±120s`, runs full `share-policy.json` validation + optional human approval, and computes the answer.
   - Host derives a fresh response key (`HKDF` info `"t3-share-response-v1"`), encrypts `{ ok, answer, citations, remainingQuotaToday }` with a fresh 96-bit IV and AAD, and writes `{ callerUid, iv, ciphertext }` to `/shareMailbox/{ownerUid}/outbox/{reqId}`.
5. **Ephemeral Zero-Retention Cleanup**:
   - Caller decrypts the response locally and immediately deletes **`/outbox/{reqId}` first, then `/inbox/{reqId}`** (preserving rule readability during deletion). Host runs a sweep timer to purge unclaimed messages after timeout.

### 2.2 Mode 2: Shared Team Room Data (Chat, Pings, Shared Skills)

For N-to-N rooms (tea-room chat, live pings, shared `SKILL.md` library):
- Users unlock with an agreed **Team Passphrase** (optionally delivered via `#key=...` Hash Fragment invite link — *exact UX TBD*). Plaintext passphrases are never transmitted to Firebase and never written to `localStorage`; if "remember unlock" is enabled, only a **non-extractable `CryptoKey`** (`extractable: false`) is persisted in IndexedDB, with one-click lock/clear.
- Client derives a 256-bit **AES-GCM** key using **PBKDF2-SHA256** (250,000 iterations, project/epoch-scoped salt).
- Ciphertext envelopes carry `{ v: 1, keyId, iv, ct }` so rotating the Team Passphrase cleanly degrades older messages instead of producing garbled text.
- **Metadata Visibility Note**: Presence online booleans, UIDs, timestamps, and ciphertext byte lengths remain visible to Firebase for routing and rules validation.
- **Rotation**: When an employee leaves the team, revoke their corporate workspace access immediately and rotate the Team Passphrase (new `keyId`) for new messages.

---

## 3. Firebase Authentication & Security Rules Design

### 3.1 Identity Verification (No Admin Keys on Desktops)
- Desktop hosts (`t3-share login`) start a short-lived local loopback listener (`http://127.0.0.1:<ephemeral-port>/callback` with CSRF `state` and 60s timeout), open the deployed Web App `/cli-auth` Google sign-in page, and store only the user's personal refresh token under `~/.t3-share/credentials.json` (`0600`, strictly outside project directories)—never a privileged `serviceAccountKey.json`.
- Revoking a user in Google Workspace or Firebase Authentication immediately blocks all **T3 Gather** and `t3-share` access.

### 3.2 RTDB Access Isolation Rules (Reference Design)

```json
{
  "rules": {
    ".read": false,
    ".write": false,
    "shareAgents": {
      ".read": "auth != null && auth.token.email_verified == true && auth.token.email.endsWith('@yourcompany.com')",
      "$ownerUid": {
        ".write": "auth != null && auth.uid === $ownerUid && auth.token.email_verified == true && auth.token.email.endsWith('@yourcompany.com')"
      }
    },
    "shareMailbox": {
      "$ownerUid": {
        "inbox": {
          ".read": "auth != null && auth.uid === $ownerUid",
          "$reqId": {
            ".write": "auth != null && auth.token.email_verified == true && auth.token.email.endsWith('@yourcompany.com') && ((newData.exists() && newData.child('callerUid').val() === auth.uid && newData.child('ciphertext').isString() && newData.child('ciphertext').val().length <= 180000) || (!newData.exists() && (auth.uid === $ownerUid || data.child('callerUid').val() === auth.uid)))"
          }
        },
        "outbox": {
          "$reqId": {
            ".read": "auth != null && (auth.uid === $ownerUid || data.child('callerUid').val() === auth.uid || root.child('shareMailbox/' + $ownerUid + '/inbox/' + $reqId + '/callerUid').val() === auth.uid)",
            ".write": "auth != null && ((auth.uid === $ownerUid && (!newData.exists() || (newData.child('callerUid').isString() && newData.child('ciphertext').isString() && newData.child('ciphertext').val().length <= 180000))) || (!newData.exists() && data.child('callerUid').val() === auth.uid))"
          }
        }
      }
    }
  }
}
```

---

## 4. `t3-share` Local Host Guardrails

Even after valid authentication and decryption, `t3-share` treats incoming questions as untrusted input:

1. **Non-Overridable Secret Blacklist (Cross-Platform & Case-Insensitive)**: Paths are normalized to POSIX `/` and matched **case-insensitively** (covering Windows and macOS case-insensitive filesystems). Even if `share-policy.json` misconfigures `"allowRead": ["**/*"]`, built-in guards unconditionally reject:
   - `.env`, `.env.*`
   - `*.pem`, `*.key`, `*.p12`, `*.pfx`, `*.jks`, `*.keystore`
   - `id_rsa*`, `id_ed25519*`, `id_ecdsa*`, `id_dsa*`
   - `.ssh/**`, `.aws/**`, `.npmrc`, `.pypirc`, `.netrc`
   - Paths matching `secrets/**`, `credentials/**`, `service-account*`
   - Absolute paths, Windows drive letters, UNC paths, null bytes, and `..` traversal
2. **Symlink & Junction Containment**: Before reading any file on disk, `fs.realpathSync.native` is resolved and verified against `path.relative(workspaceRootReal, targetReal)` so symlinks and Windows junctions pointing outside the shared root are rejected.
3. **Immutable Read-Only Mode**: `allowWrite` and `allowShell` are coerced to `false`. The optional `runtime.type === "acp-stdio"` backend is **disabled by default**; when explicitly enabled, its `cwd` is an **empty temp folder**, its `env` is allowlist-filtered, it receives only bounded text excerpts inside `<read_only_files>`, and every tool permission/write/terminal RPC from the child is denied (`cancelled` / `-32601`). Because external agent CLIs may expose built-in local tools that do not always request ACP permission, high-sensitivity projects should stay on `readonly-search`.
4. **Kill Switch & Audit Log**: Engaging the Kill Switch immediately rejects all incoming calls and automatically denies any in-flight `askApprovalFor` requests.
