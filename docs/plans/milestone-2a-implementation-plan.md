# Milestone 2a Implementation Plan: Firebase Adapters and Local Emulator Wiring

| Field | Value |
| --- | --- |
| Status | **Completed.** All steps implemented, reviewed, and verified against full DoD gates on `feat/milestone-2a`. |
| Branch | `feat/milestone-2a`, created from `feat/milestone-1` @ `618e0b5` (Milestone 1 is not merged into `main` yet) |
| Scope | `apps/client/src/kernel/firebase/`, new pure contracts (`kernel/ports/`, `shared/data/`), `apps/firestore/` rule templates and builder, `firebase.json` emulators, minimal `main.tsx` wiring |
| Source of truth | [ARCHITECTURE.md](../ARCHITECTURE.md) §2, §4, §6, §7, §9; [PLAN.md](../PLAN.md); [Milestone 1 plan](milestone-1-implementation-plan.md) conventions |
| New runtime dependencies | None (`firebase@^13.4.0` is already installed) |
| New dev dependencies | `firebase-tools` (emulators, pinned), and for `apps/firestore` only: `eslint`, `@eslint/js`, `globals`, `eslint-plugin-no-comments`, `prettier` (same versions as the client) |
| Definition of done | `corepack pnpm check`, `lint`, `test`, `format:check`, `test:e2e`, and `maintainable-check` pass; **`corepack pnpm test:emulator` passes** (Auth + Firestore + RTDB adapters sync between two clients); `corepack pnpm emulators` boots cleanly with generated dev rules |

### Revision history

| Rev | Date (JST) | Change |
| --- | --- | --- |
| 1 | 2026-12-06 | First draft. |
| 2 | 2026-12-06 | Marked completed; recorded minor implementation refinements (`data.layer.ts`, `presence.helper.ts`, `common.dto.ts`, and `GameRoomService` emulator conflict retry on `permission-denied`). |

---

## 1. Summary

Milestone 2a connects the kernel to Firebase without letting Firebase leak upward:

- **Pure contracts first.** `shared/data/` holds `zod/mini` document schemas (timestamps as epoch ms, no Firebase types). `kernel/ports/` holds the `AuthPort`, `DataPort`, and `PresencePort` interfaces. Neither imports `firebase`.
- **Adapters implement the ports.** `kernel/firebase/` is the only place that imports `firebase/*`. `main.tsx` builds the adapters and is the only caller.
- **Rules are generated, never committed.** `apps/firestore/build-rules.mjs` turns templates plus an allowlist into gitignored `.generated/` rules that `firebase.json` already points at.
- **Proof is an emulator test, not a manual click-through.** A Vitest `emulator` project signs in two fake Google users against the Auth/Firestore/RTDB emulators and checks that each adapter syncs between them.

Milestone 2b then only has to expose the ports through `kernel/sdk.ts` and build `ui/`, `plugins/lobby/`, and `plugins/chat/` on top.

**Size estimate:** about 14 new source files in `apps/client/src/`, 4 in `apps/firestore/`, 2 deleted placeholder rule files, about 1,600 lines including tests.

---

## 2. Layer placement and dependency direction

```mermaid
flowchart TD
    main["main.tsx<br/>(composition root)"]
    fb["kernel/firebase/*<br/>(adapters)"]
    ports["kernel/ports/*.port.ts<br/>(pure interfaces)"]
    sdk["kernel/sdk.ts"]
    data["shared/data/*.dto.ts<br/>(zod/mini schemas)"]
    firebase[("firebase/*")]

    main --> fb
    main --> sdk
    fb --> ports
    fb --> data
    fb --> firebase
    sdk -. "type re-export (2b consumers)" .-> ports
    ports --> data
```

| Rule (already in `.dependency-cruiser.cjs`) | Effect on 2a |
| --- | --- |
| `kernel-no-firebase-adapter` | `kernel/ports/` and `kernel/sdk.ts` cannot import `kernel/firebase/`, so ports must not depend on adapter types. |
| `firebase-only-in-adapter` | Only `kernel/firebase/` and `main.tsx` import `firebase` / `@firebase/*`. |
| `core-uses-zod-mini`, `kernel-vanilla-zustand`, `react-types-only-in-core` | Adapters use `zod/mini` and `zustand/vanilla`, never React. |
| `only-kernel-sdk-is-public` | 2b plugins reach the ports only through `kernel/sdk.ts`. |

No new dependency-cruiser rule is needed. `checkignore.json` gains `kernel/ports/` and `shared/data/`.

---

## 3. File plan

### 3.1 Pure contracts

| File | Contents |
| --- | --- |
| `shared/data/member.dto.ts` | `MemberDoc` `{ displayName, avatar: AvatarSpec, createdAt, updatedAt }` (no email, no role) |
| `shared/data/conversation.dto.ts` | `ConversationDoc` `{ type: 'group' \| 'dm', title?, participantIds, lastMessageText, lastMessageAt }`, `MessageDoc` `{ senderId, body, createdAt }`, `UserStateDoc` `{ readCursors: Record<string, number> }` |
| `shared/data/game.dto.ts` | `GameRoomDoc` `{ gameId, roomId, schemaVersion, revision, updatedAt, updatedBy, state }`, `InvitationDoc` `{ fromUid, toUid, gameId, roomId, status, createdAt }` |
| `shared/data/presence.dto.ts` | `PresenceLocation` (`'lobby'` or `GameLocation`), `StatusSession` `{ location, lastSeen }`, `PositionSample` schema matching the existing `shared/types.ts` type |
| `kernel/ports/auth.port.ts` | `AuthSnapshot` `{ status: 'unknown' \| 'signed-out' \| 'signed-in', access: 'pending' \| 'granted' \| 'denied', user }`; `AuthPort extends Readable<AuthSnapshot>` with `signInWithGoogle()`, `signOut()`, `beforeSignOut(hook): Dispose` |
| `kernel/ports/data.port.ts` | `DocRef<K>` (`{ collection: 'members', id }`, `{ collection: 'messages', parentId, id }`, …), `QuerySpec<K>` (own serialisable `where`/`orderBy`/`limit`), `SERVER_TIME` sentinel, `DataPort` with `watchDoc`, `watchQuery`, `write`, `transact`, `openGameRoom<TState>()` returning the existing `GameRoom<TState>` |
| `kernel/ports/presence.port.ts` | `PresencePort` with `start(location)`, `setLocation()`, `stop()`, `roster: Readable<Record<Uid, OnlineEntry>>`, `now()` (server-offset corrected), `publishPosition(sample)`, `watchPositions(receive): Dispose`, `setInGame(flag)` |
| `kernel/sdk.ts` | Add `export type *` for the three ports and `shared/data/*` so 2b can type against them. No runtime change. |

### 3.2 Adapters (`kernel/firebase/`)

| File | Class / export | Responsibility |
| --- | --- | --- |
| `constants.ts` | `FIREBASE_EMULATOR`, `RTDB_PATHS`, `POSITION_SYNC`, `DEMO_PROJECT` | Emulator host and ports (must equal `firebase.json`; a unit test reads it), `/status` and `/pos` paths, 200 ms interval |
| `types.ts` | `FirebaseEnv`, `ResolvedFirebaseConfig`, `TabActivity` | Internal adapter types only |
| `config.resolver.ts` | `resolveFirebaseConfig(env)` | `zod/mini` validation of `VITE_FIREBASE_*`; decides emulator mode; in emulator mode replaces project values with `demo-t3-gather` (D2) |
| `firebase.client.ts` | `FirebaseClient` | Owns the `FirebaseApp` and `Auth`; `connectData()` lazily imports `firebase/firestore` + `firebase/database` once (D3) and connects each emulator exactly once |
| `auth.adapter.ts` | `AuthAdapter implements AuthPort` | `zustand/vanilla` store fed by `onAuthStateChanged`; Google popup with `prompt=select_account` (+ optional `hd`, D11); `signOut()` awaits every `beforeSignOut` hook first, because rules deny writes after sign-out |
| `session.service.ts` | `SessionService` | On sign-in: `connectData()`, upsert `members/{uid}` (sets `access` to `granted`, or `denied` on `permission-denied`), start presence; registers presence cleanup as a `beforeSignOut` hook |
| `converter.helper.ts` | `createConverter(schema)` | `FirestoreDataConverter` from a `zod/mini` schema: `Timestamp` ↔ ms on read, `SERVER_TIME` → `serverTimestamp()` on write, invalid documents reported and skipped |
| `collection.registry.ts` | `COLLECTIONS` | Collection name → path builder + schema (`members`, `conversations`, `messages`, `userState`, `gameRooms`, `invitations`) |
| `firestore.adapter.ts` | `FirestoreAdapter implements DataPort` | `watchDoc`, `watchQuery`, `write`, `transact` (wraps `runTransaction` behind a small `DataTransaction` with `get`/`set`/`update`) |
| `game-room.service.ts` | `GameRoomService<TState> implements GameRoom<TState>` | Doc ID `{gameId}__{roomId}`; `transact()` reads, applies `change(state, { player, now })`, writes `revision + 1` (or `1` on create), `updatedBy`, `updatedAt: SERVER_TIME` |
| `presence.adapter.ts` | `PresenceAdapter implements PresencePort` | `tabId` per page load (D10); on each `.info/connected`: `onDisconnect(session).remove()` + `onDisconnect(lastSeen).set(serverTimestamp())`, then write the session; tracks `.info/serverTimeOffset`; builds the roster from `/status` (online = at least one session) |
| `position.service.ts` | `PositionPublisher`, `PositionFeed` | Publisher: quantise, drop duplicates, write immediately on start/stop/turn, otherwise at most every 200 ms via `shared/helpers/throttler.ts`, only while the tab is active. Feed: `onChild*` on `/pos`, detached while `document.hidden` or in a game, re-attached on return (first snapshot = snap to latest) |
| `index.ts` | `createFirebaseBackend({ env, tab })` | Facade used only by `main.tsx`; returns `{ auth, session, data, presence }` |

All files stay under 300 lines, depth ≤ 2, complexity ≤ 10, no comments, `export { … }` lists at the end.

### 3.3 `apps/firestore/` and root

| File | Action | Change |
| --- | --- | --- |
| `apps/firestore/package.json` | Add | Workspace package `@t3-gather/firestore`: scripts `rules:build`, `rules:build:emulator`, `emulators`, `test` (`node --test tests/`), `lint`, `format:check`; devDeps in the header table |
| `apps/firestore/allowlist.example.json` | Add | `{ "domain": "example.com", "emails": ["alice@example.com", "bob@example.com"] }` |
| `apps/firestore/firestore.rules.tmpl` | Add | Baseline rules (§5) with `{{ALLOWED_EMAIL_HASHES}}` |
| `apps/firestore/database.rules.tmpl.json` | Add | `/status` and `/pos` rules with `{{RTDB_ALLOWED}}` |
| `apps/firestore/build-rules.mjs` | Add | Exports pure `parseAllowlist`, `renderFirestoreRules`, `renderDatabaseRules`; runs `main()` only when executed directly |
| `apps/firestore/tests/build-rules.test.mjs` | Add | `node:test` cases: source precedence, invalid/duplicate/foreign-domain emails, `example.com` refused outside emulator mode, hashes are lowercase SHA-256, rendered RTDB JSON parses |
| `apps/firestore/eslint.config.js` | Add | `@eslint/js` recommended + Node globals + `no-comments` |
| `apps/firestore/firestore.rules`, `database.rules.json` | Delete | Replaced by the templates (`firebase.json` already targets `.generated/`) |
| `firebase.json` | Modify | `emulators`: `host: 127.0.0.1` per emulator, `ui: { enabled: true, port: 4000 }`, `singleProjectMode: true`. Hosting untouched (Milestone 3). |
| `.prettierrc.json` | Move | From `apps/client/` to the repo root so both packages share one style (Prettier searches upward) |
| `package.json` (root) | Modify | `check`, `lint`, `test`, `format`, `format:check` become `pnpm -r --if-present run <script>`; add `rules:build`, `emulators`, `test:emulator` |
| `apps/client/package.json` | Modify | `test:emulator` (`vitest run --project emulator`) |
| `apps/client/vite.config.ts` | Modify | Vitest `projects`: `unit` (existing include, excludes `*.emulator.test.ts`) and `emulator` (`tests/**/*.emulator.test.ts`, longer timeout, sequential) |
| `apps/client/.env.example` | Modify | Add `VITE_FIREBASE_EMULATORS` (`true` by default in dev) and optional `VITE_COMPANY_DOMAIN` |
| `checkignore.json` | Modify | Declare `kernel/ports/` and `shared/data/` |

`test:emulator` = `firebase emulators:exec --project demo-t3-gather --only auth,firestore,database "pnpm --filter @t3-gather/client test:emulator"`, after `rules:build:emulator`.

---

## 4. Key flows

### 4.1 Sign-in to presence

```mermaid
sequenceDiagram
    participant M as main.tsx
    participant A as AuthAdapter
    participant S as SessionService
    participant C as FirebaseClient
    participant F as FirestoreAdapter
    participant P as PresenceAdapter

    M->>A: createFirebaseBackend() (auth only, 0 reads)
    A-->>M: status signed-out
    M->>A: signInWithGoogle() (emulator popup in dev)
    A-->>S: status signed-in, access pending
    S->>C: connectData() (lazy chunk, emulators connected once)
    S->>F: write members/{uid} (merge, updatedAt SERVER_TIME)
    alt permission-denied
        S-->>A: access denied (stop; no presence)
    else ok
        S-->>A: access granted
        S->>P: start('lobby')
        P->>P: .info/connected → onDisconnect + session write
    end
    M->>A: signOut()
    A->>S: run beforeSignOut hooks
    S->>P: stop() (remove session, set lastSeen, detach /pos)
    A->>A: firebase signOut
```

### 4.2 `/pos` traffic gate

| Condition | Publisher | Feed |
| --- | --- | --- |
| Idle, no movement | 0 writes (duplicate sample dropped) | attached |
| Start, stop, or turn | immediate write | attached |
| Moving straight | ≤ 1 write per 200 ms | attached |
| Tab hidden | no writes | detached |
| In a game (`game:launch` → `setInGame(true)`, wired in `main.tsx`) | no writes | detached |
| Return to lobby / tab visible | resumes | re-attached; first snapshot snaps teammates to latest |

---

## 5. Rules baseline for 2a

2a ships **functional** rules: enough that allowlisted users work and everyone else is denied. Milestone 3 hardens them and adds the negative suite.

**Shared gate (Firestore):** `request.auth != null`, `sign_in_provider == 'google.com'`, `email_verified == true`, and `hashing.sha256(email.lower().toUtf8()).toHexString().lower() in [<hashes>]`.

| Path | Read | Write (2a) |
| --- | --- | --- |
| `members/{uid}` | gate | own doc; `hasOnly([displayName, avatar, createdAt, updatedAt])`; `updatedAt == request.time` (and `createdAt` on create); no delete |
| `userState/{uid}` | own | own; `hasOnly([readCursors])` |
| `conversations/{cid}` | gate and (`cid == 'team-general'` or uid in the IDs parsed from `dm_{a}_{b}`) | same membership; `hasOnly` header fields |
| `conversations/{cid}/messages/{mid}` | same as parent | create only; `senderId == auth.uid`; `createdAt == request.time` |
| `gameRooms/{gameId}__{roomId}` | gate | `revision == 1` on create, `== resource.data.revision + 1` on update; `updatedBy == auth.uid`; `updatedAt == request.time`; `gameId`/`roomId` match the doc ID; `roomId` matches `^[A-Za-z0-9-]{1,64}$` |
| `invitations/{id}` | `fromUid` or `toUid` | create by `fromUid` with `status == 'pending'`; update by `toUid` changing only `status` |

**RTDB:** `{{RTDB_ALLOWED}}` expands to `auth != null && auth.token.email_verified === true && auth.token.firebase.sign_in_provider === 'google.com' && (auth.token.email.toLowerCase() === '…' || …)`. `/status` and `/pos` are readable by the gate; each `$uid` is writable only by its owner, with `.validate` on the session shape, `lastSeen` number, and `{ x, y, f, m, t }`.

Deferred to Milestone 3: size caps, hex colour regex, `existsAfter` batch checks for messages + `lastMessage*`, the full negative suite, hosting headers.

---

## 6. Step-by-step implementation

Each step ends with all quality gates green (`check`, `lint`, `test`, `format:check`, `maintainable-check -- apps/client/src apps/firestore`), then a **checkpoint**: I stop, report, and commit only after your approval. One commit per step.

### Phase A: Tooling and emulators

#### Step 1: Branch and plan ✅ branch created

`feat/milestone-2a` from `feat/milestone-1` @ `618e0b5`; this document.

> **Checkpoint 1:** approve the plan and decisions D1–D12 (§7).

#### Step 2: Workspace tooling

`apps/firestore/package.json`, `eslint.config.js`, root `.prettierrc.json` move, recursive root scripts, Vitest `unit`/`emulator` projects, `checkignore.json` folders, `firebase-tools` install.

**Verify:** all existing gates and `test:e2e` still pass; `pnpm -r` runs the client unchanged; `firebase --version` works through `corepack pnpm --filter @t3-gather/firestore exec`.

> **Checkpoint 2:** tooling and dependency versions.

#### Step 3: Rule templates, builder, and emulator boot

Templates, `allowlist.example.json`, `build-rules.mjs` + `node:test`, `firebase.json` emulators block, delete placeholder rules.

**Verify:** `node --test` passes; `pnpm rules:build` fails without an allowlist and refuses `example.com`; `pnpm emulators` boots Auth 9099, Firestore 8080, RTDB 9000, UI 4000 with no rule compile errors, and the Emulator UI shows the generated rules. A throwaway check confirms the Firestore emulator supports `hashing.sha256(...).toHexString()` and its letter case (risk R1).

> **Checkpoint 3:** rules baseline and allowlist handling.

### Phase B: Contracts

#### Step 4: `shared/data/` DTOs and `kernel/ports/`

**Verify:** unit tests for each schema (valid doc, wrong types, extra keys); depcruise shows no `firebase` reachable from ports or `sdk.ts`.

> **Checkpoint 4:** port shapes. 2b plugins will be written against them, so this is the most important review.

### Phase C: Adapters

#### Step 5: Config resolver and `FirebaseClient`

**Unit:** resolver (prod config, emulator override to `demo-t3-gather`, opt-out, missing keys), emulator ports equal `firebase.json`.
**Emulator:** client connects all three emulators once even if `connectData()` is called twice.

#### Step 6: `AuthAdapter` and `SessionService`

**Emulator:** sign in with `GoogleAuthProvider.credential('{"sub":…,"email":"alice@example.com","email_verified":true}')`; Alice gets `access: granted`; Mallory (not allowlisted) gets `denied` and no presence; `signOut()` runs hooks before Firebase sign-out (session gone, `lastSeen` set).

> **Checkpoint 5–6:** auth lifecycle.

#### Step 7: `FirestoreAdapter`, converters, `GameRoomService`

**Unit:** converter (Timestamp ↔ ms, `SERVER_TIME`, invalid doc skipped).
**Emulator (two clients):** Bob's `watchQuery(members)` sees Alice's profile; `userState` cursor round-trip; invitation create → accept; 10 concurrent `transact` calls from Alice and Bob end at `revision == 10` with no lost update; Mallory and a third allowlisted user cannot read a DM they are not in (smoke negatives only).

> **Checkpoint 7:** data API.

#### Step 8: `PresenceAdapter` and position sync

**Unit (fake timers, fake `TabActivity`):** quantisation, duplicate drop, immediate write on turn/stop, ≤ 5 writes/s while moving, no writes while hidden or in game, feed detach/re-attach.
**Emulator:** Bob's roster sees Alice online with location; Alice `goOffline()` → session removed and `lastSeen` set by `onDisconnect`; Alice moves → Bob's feed receives `{ x, y, f, m, t }` with server-corrected `t`.

> **Checkpoint 8:** presence semantics.

### Phase D: Wiring and docs

#### Step 9: `index.ts` facade and `main.tsx` wiring

`main.tsx` creates the backend, shows a dev status line (auth status, access, online count) with Sign in / Sign out buttons in the existing demo panel, publishes the local player's samples, and maps `game:launch`/`game:exit` to `setInGame`. Auth emulator banner disabled so it does not cover the demo.

**Verify:** existing Playwright suite passes with no emulator running; manual: two browser tabs as Alice and Bob against `pnpm emulators` show online count 2 and live `/pos` in the Emulator UI.

> **Checkpoint 9:** wiring.

#### Step 10: Docs and definition of done

Update ARCHITECTURE.md §3, §6 (also fixes the stale `/presence` paths in §6 step 2.2 to the split `/status` + `/pos` layout), §9; PLAN.md (2a completed); README "Local development with emulators"; this plan's status. Run the full DoD.

> **Checkpoint 10:** milestone sign-off.

---

## 7. Decisions that need your approval

| ID | Decision | Recommendation and reason |
| --- | --- | --- |
| D1 | Where contracts live | **Ports in `kernel/ports/`, DTOs in `shared/data/`.** Adapters implement pure interfaces, so 2b plugins type against `sdk.ts` and never see Firebase; tests can substitute fakes. |
| D2 | Emulator project | **`demo-t3-gather`, forced by the resolver in dev emulator mode** (opt-out `VITE_FIREBASE_EMULATORS=false`). `demo-*` projects need no credentials and can never reach production, even with real values in `.env.local`. |
| D3 | Bundle split | **Auth eager, Firestore + RTDB lazy** after sign-in. Keeps the signed-out screen light and matches "0 reads before sign-in". |
| D4 | Allowlist sources | `ALLOWLIST_EMAILS` env → `allowlist.local.json` → `allowlist.example.json` **only with `--emulator`**. Deploy builds refuse `example.com`. |
| D5 | Rules depth in 2a | **Functional baseline** (§5); hardening and negative suite stay in Milestone 3 as planned. |
| D6 | End-to-end proof | **Vitest `emulator` project via `firebase emulators:exec`**, with fake Google credentials; not part of `pnpm test` (needs Java 21, which is installed). Playwright against the emulator popup is left for 2b. |
| D7 | `/pos` on disconnect | **Keep the last position** (no `onDisconnect` remove). Online status comes from `/status`; returning users reappear where they left. |
| D8 | Quantisation | **Integer tiles** for `x`, `y` (the lobby is grid-based); integer ms for `t`; identical samples are not written. |
| D9 | `apps/firestore` tooling | **Workspace package** with `firebase-tools` pinned, root-shared Prettier config, its own small ESLint config, `node:test` for the builder (no extra test library). |
| D10 | `tabId` | **New `crypto.randomUUID()` per page load**, so a duplicated tab never shares a session key. |
| D11 | Google provider params | `prompt=select_account` and optional `hd` from `VITE_COMPANY_DOMAIN` as a UX hint only; rules enforce access. |
| D12 | `main.tsx` size | `main.tsx` already triggers a `max-lines` warning (537 > 300) as the temporary demo. 2a adds about 40 lines there; the warning goes away when 2b replaces the demo with `ui/`. |

---

## 8. Risks and mitigations

| ID | Risk | Mitigation |
| --- | --- | --- |
| R1 | Firestore emulator support or letter case of `hashing.sha256(...).toHexString()` | Checked in Step 3; `.lower()` on both sides; fallback is plaintext lowercased emails in gitignored rules (decision needed only if the check fails). |
| R2 | Firebase JS SDK in Vitest Node (Firestore gRPC, RTDB WebSocket) | Use separate named apps per test user and `terminate`/`goOffline` in `afterAll`; Step 5 proves it first. |
| R3 | Port 8080 or 4000 already in use on this machine | Ports live in `firebase.json` and `constants.ts`; a unit test keeps them equal, so changing one is a single edit plus the test. |
| R4 | `firebase-tools` is a large install | Dev-only, in `apps/firestore` only; CI (Milestone 3) needs it anyway. |
| R5 | Existing E2E breaks because dev mode now points at emulators | Auth makes no request until used and the banner is disabled; Step 9 runs `test:e2e` with no emulator. |
| R6 | RTDB rules evaluated for `onDisconnect` at registration time | Hooks are registered after sign-in and cancelled in `stop()`; covered by the Step 8 emulator test. |

---

## 9. Out of scope

- React `ui/` (`index.tsx`, `SignInView.tsx`), `plugins/lobby/`, `plugins/chat/`, exposing ports on `KernelContext` (Milestone 2b).
- Hardened rules, emulator negative suite, hosting security headers, `.github/workflows/deploy.yml` (Milestone 3).
- App Check (after Milestone 3).
