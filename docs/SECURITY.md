# Security & End-to-End Encryption Model

**t3-gather** uses a **Defense-in-Depth** model assuming that browsers are untrusted clients, LLM prompts can contain adversarial instructions, and even the cloud relay provider should never hold plaintext secrets or project excerpts.

---

## 1. Threat Boundaries Overview

| Threat Vector | Primary Mitigation | Enforcement Layer |
| :--- | :--- | :--- |
| Unauthorized external users | Google OAuth + verified `@yourcompany.com` email domain lock | Firebase Auth & Server Security Rules |
| Teammate snooping on 1:1 agent answers | Per-pair mailbox read rules (`uid === ownerUid \|\| uid === callerUid`) + immediate deletion | Firebase RTDB Security Rules |
| Cloud provider / DB admin reading payloads | **Client-side AES-256-GCM E2EE** (1:1 automatic ECDH + group Team Passphrase) | Browser WebCrypto + Host Node `node:crypto` |
| Teammate spoofing another colleague's identity | RTDB rule enforces `newData.child('callerUid').val() === auth.uid` | Firebase RTDB Server Rules |
| Prompt injection reading `.env` / SSH keys | Non-overridable built-in deny regexes + `share-policy.json` whitelist + `realpath` symlink check | `t3-share` Host Policy Engine |
| Runaway token bills on sharer's account | Read-only zero-LLM `readonly-search` default + `allowWrite: false` + `allowShell: false` + daily quota cap | `t3-share` Policy & Quota Tracker |
| Sensitive file disclosure | `askApprovalFor` globs block response until owner clicks **Allow Once** in UI + global **Kill Switch** | `t3-share` Host Broker |
| Compromised Admin SDK key leak on desktops | **Zero `serviceAccountKey.json` files deployed.** Desktop hosts sign in strictly as individual OAuth users | OAuth Per-User Credential Model |

---

## 2. End-to-End Encryption (E2EE) Specification

HTTPS/TLS protects packets between clients and Firebase, **not** data sitting inside Firebase storage or inspected by server-side operators. E2EE closes that gap using standard WebCrypto (`SubtleCrypto`) and Node.js `node:crypto` primitives.

### 2.1 Mode 1: 1:1 `t3-share` Agent & File Queries (Automatic Key Exchange — Zero Passphrase)

Colleagues **do not** need to configure keys or remember passwords to ask a teammate's `t3-share` host a question:

1. **Host Ephemeral Keypair Startup**:
   - When `t3-share start` runs, it generates an **ECDH P-256** keypair in memory (`hostPriv` stays strictly in local RAM; `hostPub` JWK/SPKI is published to `/shareAgents/{ownerUid}`).
2. **Caller Request Derivation**:
   - The caller (T3 Gather Browser UI or `t3-share connect` CLI) generates a single-use ephemeral **ECDH P-256** keypair `(reqPriv, reqPub)`.
   - Both sides share the **6-digit Share Code** out-of-band (or via link).
   - Caller computes `sharedSecret = ECDH(reqPriv, hostPub)`, then derives a 256-bit AES key via **HKDF-SHA256** binding both public keys and the `shareCode` as salt/info—preventing silent key substitution without knowing the Share Code.
3. **Request Encryption & Submission**:
   - Caller encrypts JSON payload `{ question, requestedPaths, ts, nonce }` with **AES-256-GCM** (random 96-bit IV) and writes `{ callerUid, reqPub, iv, ciphertext }` to `/shareMailbox/{ownerUid}/inbox/{reqId}`.
4. **Host Verification, Decryption & Response Encryption**:
   - Host derives the identical AES key via `ECDH(hostPriv, reqPub)` + HKDF-SHA256 + `shareCode`, decrypts the request, runs full `share-policy.json` validation + optional human approval, and computes the answer.
   - Host derives a fresh response key (`HKDF` info `"t3-share-response-v1"`), encrypts `{ ok, answer, citations, remainingQuotaToday }` with a fresh 96-bit IV, and writes to `/shareMailbox/{ownerUid}/outbox/{reqId}`.
5. **Ephemeral Zero-Retention Cleanup**:
   - Caller decrypts the response locally and immediately deletes both `/inbox/{reqId}` and `/outbox/{reqId}`. Host runs a sweep timer to purge unclaimed messages after timeout.

### 2.2 Mode 2: Shared Team Room Data (Chat, Pings, Shared Skills)

For N-to-N rooms (tea-room chat, live pings, shared `SKILL.md` library):
- Users enter an agreed **Team Passphrase** once in the client (stored only in browser memory/optional local vault—never transmitted to Firebase).
- Client derives a 256-bit **AES-GCM** key using **PBKDF2-SHA256** (250,000 iterations, project-scoped salt).
- All chat text, ping notes, and `SKILL.md` bodies are encrypted before RTDB/Firestore write.
- **Metadata Visibility Note**: Presence online booleans, UIDs, timestamps, and ciphertext byte lengths remain visible to Firebase for routing and rules validation.
- **Rotation**: When an employee leaves the team, revoke their `@yourcompany.com` workspace access immediately and rotate the Team Passphrase for new messages.

---

## 3. Firebase Authentication & Security Rules Design

### 3.1 Identity Verification (No Admin Keys on Desktops)
- Desktop hosts (`t3-share`) authenticate via user OAuth PKCE / browser login and store only their personal refresh token locally—never a privileged `serviceAccountKey.json`.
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
            ".write": "auth != null && auth.token.email_verified == true && auth.token.email.endsWith('@yourcompany.com') && ((newData.exists() && newData.child('callerUid').val() === auth.uid) || (!newData.exists() && (auth.uid === $ownerUid || data.child('callerUid').val() === auth.uid)))"
          }
        },
        "outbox": {
          "$reqId": {
            ".read": "auth != null && (auth.uid === $ownerUid || root.child('shareMailbox/' + $ownerUid + '/inbox/' + $reqId + '/callerUid').val() === auth.uid)",
            ".write": "auth != null && (auth.uid === $ownerUid || (!newData.exists() && data.child('callerUid').val() === auth.uid))"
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

1. **Non-Overridable Secret Blacklist**: Even if `share-policy.json` misconfigures `"allowRead": ["**/*"]`, built-in guards unconditionally reject:
   - `.env`, `.env.*`
   - `*.pem`, `*.key`, `*.p12`, `*.pfx`, `*.jks`, `*.keystore`
   - `id_rsa*`, `id_ed25519*`, `id_ecdsa*`, `id_dsa*`
   - `.ssh/**`, `.aws/**`, `.npmrc`, `.pypirc`, `.netrc`
   - Paths matching `secrets/**`, `credentials/**`, `service-account*`
   - Absolute paths, Windows drive letters, null bytes, and `..` traversal
2. **Symlink Containment**: Before reading any file on disk, `fs.realpathSync` is resolved and verified against `path.relative(workspaceRootReal, targetReal)` so symlinks pointing outside the shared root are rejected.
3. **Immutable Read-Only Mode**: `allowWrite` and `allowShell` are coerced to `false`. When `runtime.type === "acp-stdio"` spawns an external ACP CLI, its `cwd` is an **empty temp folder**, it receives only bounded text excerpts inside `<read_only_files>`, and every tool permission/write/terminal RPC from the child is denied (`cancelled` / `-32601`).
4. **Kill Switch & Audit Log**: Engaging the Kill Switch returns `HTTP 503` / immediate error for all incoming calls and automatically denies any in-flight `askApprovalFor` requests.
