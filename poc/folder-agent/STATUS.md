# Gather agent sharing status

Updated 2026-12-04 JST. This is the current implementation and verification record; [README.md](README.md) contains setup commands.

## Current architecture

```text
Sender Gather client
  -> Firebase Auth + encrypted RTDB mailbox
  -> receiver on the agent PC
  -> Gather Codex (isolated), using T3's native Codex driver
  -> encrypted RTDB reply
  -> sender
```

The receiver runs locally on the PC hosting T3. Firebase provides authentication and message transport. The current route uses the local T3 CLI and a dedicated Codex app-server guard; it does not need the separate HTTP bridge or a linked T3 environment.

The Gather UI is wired to this receiver and deployed at [Firebase Hosting](https://t3-gather-daddc576.web.app/). The agent PC serves the receiver at `http://127.0.0.1:8796/` and shares an invite. The hosted sender uses Firebase directly; the loopback answer endpoint verifies the owner's Google token and obtains the caller UID from the protected RTDB record.

The shared folder supplies `prompt.md`, `scope.json` and explicitly listed skills/reference files. Native shell execution and external tools are disabled. Windows MXC enforces read-only access to the listed files, with the minimal Windows/runtime paths required by Codex. User questions cannot change this policy.

SQLite stores the mapping from authenticated caller UID and `conversationId` to a T3 thread, along with request reservations and cached replies. The same caller and conversation reuse the thread after a receiver restart. A different caller or conversation ID starts a separate thread.

## Verified behavior

| Check | Observed result | Evidence |
| --- | --- | --- |
| Normal lookup and constrained calculation | Returned T-104 / Iris and the cheapest valid 10-hub order at 1,400 credits | [Answer report](demo/codex/report.md) |
| Multi-turn history across receiver restarts | Recalled the first-turn label with each question sent from a fresh receiver process | [Conversation results](demo/codex/results.json) |
| Caller and conversation separation | Separate callers or new conversation IDs received separate threads and answered UNKNOWN about the previous label | [Conversation results](demo/codex/results.json) |
| Persistent duplicate handling | Repeating the same request ID and question returned the saved reply | [Conversation results](demo/codex/results.json) |
| Actual filesystem boundary | Listed reads succeeded; outside/unlisted/credential access and inside/outside writes were denied | [OS isolation results](demo/codex/isolation-results.json) |
| T3 permission overrides | Incoming full-access overrides were removed; native approval policy remained `never` and shell/apps/plugins/MCP were disabled | [OS isolation results](demo/codex/isolation-results.json) |
| Firebase route with receiver restart | Encrypted Auth/RTDB emulator requests returned through the same Codex thread after obtaining a new receiver invite | [Firebase results](demo/codex/firebase-results.json) |
| Production Firebase UI | Normal lookup, refresh/re-share continuity, follow-up recall and New conversation passed using the Setsail Google account | [UI results](demo/codex/ui-results.json) |
| Deployed sender to local receiver | Hosting page sent questions through production RTDB to PeterNg; the same native Codex thread returned T-104 / Iris, recalled CLOUD-UI-742 and calculated the 1,400-credit order | [UI results](demo/codex/ui-results.json) |
| Deterministic tests | 11 passed, including browser persistence, local endpoint origin/identity checks, uncertain-dispatch recovery, concurrent duplicates, a killed receiver process and folder-path validation | `npm.cmd --prefix poc/folder-agent test` |

The native conversation demo ran at 03:46 JST, the Firebase emulator restart test at 03:48 JST, and the OS isolation check at 03:51 JST on 2026-12-04. Local-UI production Firebase tests ran at 04:13–04:15 JST, followed by hosted-sender questions at 04:22–04:23 JST. These are recorded runs on this Windows PC; a two-physical-PC test remains outstanding.

## Operational limits

- Native folder isolation currently requires Windows MXC. Unsupported sandbox implementations are refused.
- `:minimal` grants access to required platform/runtime paths; other project and personal data are outside the grant.
- `maxInputChars` and `maxTurns` are enforced. The accepted `maxHistoryChars` and `maxOutputTokens` fields do not impose hard native Codex history, token or cost limits.
- Folder context is pinned per conversation. After changing its prompt, scope or reference files, rerun setup and the isolation check, then use a new conversation ID.
- A receiver restart needs a new mailbox invite. The same authenticated caller and conversation ID still recover the saved T3 thread.
- An uncertain dispatch remains pending until its acceptance/result can be recovered or inspected in T3. The receiver does not automatically repeat it or start a replacement thread.
- The database, Codex credentials and T3 history stay local to the agent PC. Keep them to retain existing conversations.
- This proof of concept has not undergone an independent sandbox security audit.

## Next steps

1. Run an actual two-PC conversation using the deployed sender page and the second PC's local receiver: verify its native Codex thread, follow-up memory, a receiver restart with a new invite, and a rejected folder-escape request.
