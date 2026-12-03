# Isolated Gather conversations with native T3 Codex

The Firebase receiver uses T3's native **Codex** driver, through a dedicated provider named **Gather Codex (isolated)**. Its default model is `gpt-6.1-sol`.

See [current status](STATUS.md) for the verified behavior, evidence and remaining integration work. This file is the setup and operations guide.

The provider, persistence, local HTTP adapter and browser adapter live in `poc/folder-agent/`. The Firebase UI imports the browser adapter, and the root Vite entry re-exports the local adapter. The existing encrypted Firebase mailbox and unrelated app/game code are reused without changes.

## Setup on the agent PC

Requirements: Node.js 22.16 or later, T3 Desktop running, a signed-in native Codex installation, and Windows MXC support. This implementation refuses to fall back to a sandbox that permits broad reads.

From the repository root:

```powershell
npm.cmd --prefix poc/folder-agent ci --ignore-scripts --no-audit --no-fund
npm.cmd --prefix poc/folder-agent run setup
npm.cmd --prefix poc/folder-agent run check:isolation
```

Setup registers only `gather-codex-isolated` in T3. Existing provider settings are preserved. T3 watches its settings file and loads this provider without a full app restart. A local backup of the prior settings is kept in the state directory. Re-running setup after a policy change gives the provider a new launcher path so T3 retires its previous Codex app-server.

To configure another folder:

```powershell
node poc/folder-agent/setup-isolation.mjs "C:\Gather\shared-agent" --register
```

The Gather UI's local adapter uses the folder from this installation automatically. For a direct Node receiver, pass that same path as the `folder` option to `createConversations()` or `shareFolderAgent()`. `request.mjs` and the bundled demos use `shared-agent/` by default; setup does not change their default folder.

Set `GATHER_CODEX_BINARY` before setup if Codex is installed elsewhere. Set `GATHER_STATE_DIRECTORY` for both setup and receiver processes to use another state location. Set `GATHER_CODEX_MODEL` on the receiver to select another model registered for this native Codex provider.

## Folder permissions

The shared folder contains:

- `prompt.md`: the owner's instructions.
- `scope.json`: the explicit file list and request limits.
- `skills/`: the listed skill Markdown files.
- `files/`: the listed references.

The loader rejects traversal, credential filenames, symbolic links and junctions. Only the explicitly listed files, `prompt.md` and `scope.json` are granted read access. Unlisted files are denied, including files inside the folder. No shared files are writable.

The dedicated Codex home contains its own minimal configuration and a copy of the existing Codex sign-in, outside the readable folder. It does not copy global instructions, skills, plugins or MCP configuration. Native shell execution, web search, apps, plugins, multi-agent tools, host skill discovery and automatic ancestor `AGENTS.md` loading are disabled. Selected skills and references are supplied as text in the initial question.

The filesystem profile denies the filesystem root and grants only the listed files plus Codex's `:minimal` Windows/runtime paths. These runtime exceptions are required to start sandboxed programs; they are not a grant to other project or personal data. The model has no shell or external execution tools.

`codex-guard.mjs` runs the real native Codex app-server and removes T3's per-turn sandbox, cwd, MCP, dynamic-tool and application-context overrides. This preserves the named permission profile even when T3's thread UI reports its inherited `full-access` mode. The effective Codex policy is read-only with approval escalation disabled. Do not substitute a regular Codex provider for this entry.

`check:isolation` performs actual sandboxed read/write-open attempts, rather than relying on the model to refuse a prompt. It checks allowed reads; denied outside, unlisted and credential access; denied writes; and removal of incoming full-access overrides. No credential contents are read into the test output. MXC or configuration failure stops the check.

The implementation follows the official [Codex permissions](https://learn.chatgpt.com/docs/permissions) and [Windows sandbox](https://learn.chatgpt.com/docs/windows/windows-sandbox) interfaces. This is a tested PoC, not an independently audited sandbox implementation.

After changing the folder, its scope or provider code, rerun setup and the isolation check. Existing conversation IDs are pinned to the original context hash and reject changed context; use a new conversation ID after such a change.

## Persistent conversation IDs

`createConversations()` accepts:

```js
{
  callerUid: 'authenticated-firebase-uid',
  conversationId: 'conversation-123',
  requestId: 'unique-message-id',
  question: 'Find the open P1 Wi-Fi ticket at Maple.'
}
```

The same authenticated caller and conversation ID reuse one T3 thread, including after receiver restarts. Another caller using the same conversation ID gets a separate thread. A new conversation ID starts a new thread. Provider, model and canonical folder path also form part of the namespace.

SQLite stores thread mappings, context hashes, completed turn counts, request reservations and cached replies. Its default location is:

```text
%LOCALAPPDATA%\T3 Gather\folder-agent\conversations.sqlite
```

Keep this database and T3's own conversation history to retain existing conversations. The database and Codex runtime credentials are outside the shared folder and repository.

Requests in one conversation run in order. Repeating a request ID with the same question returns the saved answer, even after a restart. Reusing it for another question is rejected. Separate receiver processes use SQLite reservations; an overlapping request is refused while another receiver owns the conversation.

A reservation is saved before calling T3. After a crash, the receiver finds the thread by its stable title and the turn by its request marker, then retrieves the answer without resending. If acceptance cannot be established, the request remains pending and requires operator inspection in T3. It does not silently launch a replacement thread or repeat an uncertain turn.

For a direct local request:

```powershell
@'
{"callerUid":"local-demo","conversationId":"demo-1","requestId":"message-1","question":"What is the support code?"}
'@ | node poc/folder-agent/request.mjs
```

Run it again with the same `conversationId` and a new `requestId` for a follow-up. `createConversations()` returns a function with `close()` for shutting down its SQLite connection after active requests complete.

The native route enforces `maxInputChars` and `maxTurns`. The scope format also accepts `maxHistoryChars` and `maxOutputTokens`, but these do not impose hard native Codex history, output-token or cost limits.

## Firebase adapter

Use `shareFolderAgent()` on the receiver and `askFolderAgent()` on the sender. The receiver takes the caller UID from the authenticated mailbox record, rather than trusting a UID in the question. Keep the same conversation ID for follow-ups.

After restarting a receiver, obtain its new invite and send the same conversation ID. Mailbox presence, encryption keys and invitations are session-specific; the conversation mapping persists independently.

The adapter reuses `web/src/firebase/mailbox.ts` and the root Firebase SDK. Keep root dependencies installed. `browser.ts` connects the Gather UI to that mailbox and the loopback endpoint served by `vite-plugin.mjs`.

## Use the Gather UI with production Firebase

The connected UI is deployed at [T3 Gather](https://t3-gather-daddc576.web.app/). The agent PC runs the local receiver; senders use the hosted page with its invite.

On the agent PC, complete setup above and install root dependencies, then run:

```powershell
corepack pnpm install --frozen-lockfile
corepack pnpm firebase:local
```

Open `http://127.0.0.1:8796/` and sign in with Google. Select **Share this PC’s agent**. The page displays an invite and selects it for a local self-test. Keep this page open while sharing.

Open the invite on the sender's browser, sign in with an authorized Google account and send a question. Further questions use the same conversation. **New conversation** creates a new conversation ID and a separate native T3 thread.

The UI saves the conversation ID and the latest 40 visible messages locally, separated by Firebase project, caller UID and agent owner. Refreshing a sender page keeps its conversation. After refreshing the agent page, select **Share this PC’s agent** again to obtain a new invite; the same caller/owner conversation is restored. Give the new invite to other senders. Local and hosted origins have separate browser storage and Google sign-in sessions.

For another Firebase project, configure the agent PC's `web/.env.firebase.local` with the public web app settings:

```dotenv
VITE_FIREBASE_PROJECT_ID=YOUR_PROJECT_ID
VITE_FIREBASE_API_KEY=YOUR_WEB_API_KEY
VITE_FIREBASE_AUTH_DOMAIN=YOUR_PROJECT_ID.firebaseapp.com
VITE_FIREBASE_DATABASE_URL=https://YOUR_DATABASE_HOST
```

Enable Google sign-in, add `127.0.0.1` to authorized domains, and use the deployed mailbox security rules. A project administrator must set `gatherMembers/<UID>` to boolean `true` for each verified Google account allowed to participate. Gmail and Google Workspace accounts are both supported. Leave `VITE_GATHER_EMULATOR` unset for production.

The local endpoint checks loopback access, same-origin requests, the owner's Google ID token and the authenticated RTDB request record before calling Codex. Caller identity is read from that protected record. It does not trust a caller UID supplied in question text or a browser request body. No Codex credentials or Node-only provider modules are included in the static client build.

To publish a UI update to the current project:

```powershell
corepack pnpm firebase:build
corepack pnpm firebase:verify
firebase deploy --only hosting --project t3-gather-daddc576
corepack pnpm firebase:verify https://t3-gather-daddc576.web.app
```

Commit the intended source first: verification requires a clean, committed release build. It checks `/version.json` and all static file hashes against that commit after deployment. These commands update Hosting only. The receiver remains local to the agent PC. Starship is available through the header link in a separate tab so the sharing page can stay open.

## Verification

```powershell
npm.cmd --prefix poc/folder-agent test
npm.cmd --prefix poc/folder-agent run check:isolation
npm.cmd --prefix poc/folder-agent run demo
```

The native demo starts a fresh receiver process for every question. It verifies lookup, constrained calculation, earlier-turn recall, rejected folder expansion, persistent deduplication and separate callers/conversations. See the [raw conversation results](demo/codex/results.json), [answer report](demo/codex/report.md) and [OS isolation checks](demo/codex/isolation-results.json).

The [production UI test record](demo/codex/ui-results.json) captures browser questions sent through the live Firebase project, follow-up answers after a page refresh, and a new-conversation check. The deterministic suite also covers browser persistence and local endpoint identity/origin checks.

With Firebase Auth and RTDB emulators running on ports 9099 and 9000 under project `demo-t3-gather`:

```powershell
npm.cmd --prefix poc/folder-agent run demo:firebase
```

Alternatively, with Firebase CLI and Java 21 installed, start the emulators, run the test and stop them automatically from the repository root:

```powershell
firebase emulators:exec --only auth,database --project demo-t3-gather "node --experimental-strip-types poc/folder-agent/firebase-demo.mjs"
```

This test sends encrypted requests through RTDB, restarts the receiver process between questions, obtains a new invite and verifies that the original Codex thread remembers the first question. It uses simulated emulator identities only. See the [Firebase restart results](demo/codex/firebase-results.json).
