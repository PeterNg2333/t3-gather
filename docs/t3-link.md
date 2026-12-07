# Link to T3

Link to T3 shares an aggregate activity flag from the T3 instance on the same computer. A thread must be `starting` or `running` to count. An open app, idle thread, queued task, or approval wait does not count as active work.

## Start the local helper

From the repository root, with Node 22.16 or later:

```powershell
corepack pnpm install --frozen-lockfile
Copy-Item apps/t3-link/.env.example apps/t3-link/.env.local
```

Set `GATHER_T3_MCP_URL` in `apps/t3-link/.env.local` to this computer's local T3 `/mcp` endpoint, then run:

```powershell
corepack pnpm t3-link
```

The example uses `http://127.0.0.1:3773/mcp`, the existing PoC endpoint. Verify the endpoint in the local T3 configuration rather than assuming every computer uses that port. Only loopback HTTP(S) URLs ending exactly in `/mcp` are accepted. Missing configuration produces `NOT_CONFIGURED`; the helper does not substitute demo activity.

The helper listens only at `http://127.0.0.1:17879`. It does not start automatically with Gather.

## Approve and connect

1. Sign in to Gather and open **Link to T3** from the dock.
2. Click **Connect**. A separate tab opens the local helper, which starts the official MCP SDK OAuth flow.
3. Approve **Read only** directly in T3. The activity connection requests `orchestration:read` and calls only `t3_thread_list`. Question answering is a separately configured route described below.
4. Return to Gather. The status updates on the next poll, within approximately 30 seconds. If the browser asks for access to the local network, allow it for Gather so the page can reach the helper.

An opt-in preference is stored per signed-in Gather user on that browser. Later visits resume polling without opening another approval tab. **Disconnect** removes that preference and stops sharing immediately. It leaves the helper's current approval available to other Gather tabs on this computer. Close the helper to discard its in-memory credentials and require a fresh approval next time.

## Data and failure behavior

The helper calls `t3_thread_list` with all projects, subagents, and the `starting` and `running` status filters. It returns only:

```json
{ "active": true, "at": 1796590000000 }
```

The activity response contains no thread names, project identifiers, messages, authorization codes, or MCP tokens. OAuth client information, tokens, PKCE verifier, and callback state stay in the helper process memory. Callback state is single use and expires after five minutes.

The helper rejects unexpected Host and Origin headers, permits only the production Gather sites and the documented local development ports, and disables caching. Its activity endpoint accepts only GET and its CORS preflight. Other routes handle explicit approval, its callback, and optional question answering.

Gather polls the local helper every 30 seconds and emits `t3:activity` with the actual sample. It stops activity on an unavailable helper, revoked approval, stale response, disconnect, sign-out, or disposal. Samples older than 90 seconds are rejected, leaving headroom between healthy polls. An approval problem returns `APPROVAL_REQUIRED`; a running helper that cannot reach T3 returns `UNAVAILABLE`. A stopped helper is shown as unavailable in Gather. Short runs entirely between polls may be missed.

The kernel handles teammate presence sharing and Farm consumes the resulting activity intervals. The local plugin contains no Firebase access or gameplay logic.

Farm keeps observed intervals locally and automatically persists one batch every 120 seconds while mounted. Idle gaps remain separate; a batch never fills them in as work. Clicking Claim settles pending observations in that action's single transaction. Closing Farm discards any observations not yet saved; use Claim before leaving to settle them. Failed writes retain up to five minutes of recent observations for the next batch. This interval affects Farm reward persistence, not chat, movement, or the kernel's independent presence updates.

## Questions from the unified input

Press the original Chat icon in the bottom Gather bar to expand the input alongside the toolbar. Press it again to collapse the input and preserve the draft. The `@` recipient picker appears on a translucent card above the bar. Select `general`, a teammate, `T3`, or `agent` to show three recent messages or an assistant hint/reply on that card. The history chevron hides the card while keeping the input open. On narrow screens, the other toolbar actions remain available through Gather menu. Arrow keys and Enter select a recipient. Enter sends; Shift+Enter inserts a newline. IME composition does not send. Assistant responses are not posted to team chat. People → Message also opens the inline input for that teammate.

Configure these independent settings in `apps/t3-link/.env.local`, then restart the helper:

| Setting                | Purpose                                                                 |
| ---------------------- | ----------------------------------------------------------------------- |
| `GATHER_T3_THREAD_ID`  | ID of one existing local T3 conversation. Leave empty to disable `@T3`. |
| `GATHER_ACP_COMMAND`   | Executable for an installed ACP agent. Leave empty to disable `@agent`. |
| `GATHER_ACP_ARGS_JSON` | JSON array of command arguments, for example `["C:/agents/agent.mjs"]`. |
| `GATHER_ACP_CWD`       | Absolute working directory passed to the agent and ACP session.         |

`@T3` uses the installed `t3 thread send --json --wait` CLI, with the question on stdin, and returns only a completed text answer from the configured conversation. It preserves that conversation's model, history and permissions. It does not create conversations or choose a provider automatically. Select an idle conversation intended for Gather questions; do not bind the conversation currently implementing the integration. Enabling questions does not expand the activity OAuth scope.

`@agent` starts the configured executable directly, negotiates ACP, creates a session and collects `agent_message_chunk` notifications. Each question starts a fresh session. It advertises no filesystem or terminal client capabilities, passes no MCP servers, and declines ACP permission requests. These are protocol choices, not an operating-system sandbox: the installed agent still has its own process permissions and configured model connection. Authentication must already be set up in that agent. On Windows, use a real executable such as `node.exe` with the agent script as an argument; `.cmd` launchers are not supported by this direct execution path.

The existing installed **Gather Folder** ACP POC uses `node.exe` with `poc/folder-agent/agent.mjs`. Its default model service is `http://127.0.0.1:8794/v1/chat/completions`; the process can start while that model service is unavailable. The newer [folder POC setup](../poc/folder-agent/README.md) describes a separate native Codex route, which is not an ACP executable. No model or agent is silently substituted.

For that installed ACP provider, use its executable and arguments from T3 Settings → Providers. Set `GATHER_ACP_CWD` to the repository root and bind `GATHER_T3_THREAD_ID` to its existing Gather Folder conversation. The local llama.cpp service must also be running. On this installation, the existing runtime is under `%LOCALAPPDATA%\T3 Gather\Model Runtime`, using `qwen2.5-0.5b-instruct-q4_k_m.gguf`, alias `gather-text`, and loopback port `8794`. Check `/health` before testing. Starting the ACP executable does not start the model service.

The ACP POC supports [session loading and history replay](https://github.com/agentclientprotocol/agent-client-protocol/blob/main/docs/protocol/v1/session-setup.mdx). It saves completed turns atomically under `%LOCALAPPDATA%\T3 Gather\folder-agent\acp-sessions`, namespaced by the configured folder. `GATHER_FOLDER_SESSION_DIRECTORY` overrides that storage location. Closing a session releases memory and retains its saved history. A changed folder context or missing saved session is rejected; it is never silently replaced with an empty conversation. Older sessions created before persistence need an explicit import of their actual completed T3 messages. The integration check recovered the selected test conversation this way. Fresh `@agent` sessions also leave provider-side history here.

`GET /qa/config` reports only `{ "t3": boolean, "agent": boolean }` configuration flags. `POST /qa/ask` accepts `{ "id": "unique-request-id", "target": "t3" | "agent", "text": "question" }`, with a 2,000-character question limit and a 16 KB request-body limit. Both require an allowed Origin. Blank configuration returns `NOT_CONFIGURED`. Requests to the same target are serialized by rejecting concurrent questions with `BUSY`. The most recent 100 request IDs, including failures, are deduplicated in memory; restart clears that cache. There is no automatic retry after uncertain dispatch.

Cancellation and sign-out discard the browser response and abort its helper request. ACP cancellation terminates the child process. A T3 turn already sent can continue in T3; inspect its conversation before sending again. Replies are limited to 64,000 characters. Questions and replies are transient in Gather and are not written to Firestore/RTDB; the selected T3 conversation and model provider retain data according to their own configuration.

## Verification

```powershell
corepack pnpm --filter @t3-gather/t3-link test
corepack pnpm --filter @t3-gather/client exec vitest run --project unit tests/plugins/t3-link
node --test poc/folder-agent/provider.test.mjs
```

The tests inject MCP status and OAuth results, exercise real loopback HTTP requests, and cover origin and host rejection, aggregate-only responses, revoked approval, stale data, opt-in persistence, and sign-out cancellation. Question tests cover request identity, concurrent requests, duplicate failures, Unicode JSON, payload limits, response matching and sign-out cancellation. An actual ACP fixture subprocess verifies initialization, session creation, streamed chunks, declined permission requests and cancellation. The folder-provider tests verify history after a process restart, replay, session isolation and rejection of changed context. Ordinary browser tests use intercepted helper replies; the opt-in live tests below use the real configured services.

During the 2026-12-07 JST integration check, both helper routes and the live unified-input browser test returned the correct `MAPLE-742` support code from the real Gather Folder project reference using the existing local model. `@agent` used the installed ACP executable; `@T3` continued the existing Gather Folder conversation. The model service and local helper must remain running for these routes to work. This verifies the tested reference question, not general answer quality.

To check real answers through the unified input, configure both targets and start their dependencies, then run:

```powershell
corepack pnpm --filter @t3-gather/firestore rules:build:emulator
corepack pnpm --filter @t3-gather/firestore exec firebase emulators:exec --project demo-t3-gather --only auth,firestore,database "corepack pnpm --filter @t3-gather/client exec playwright test --config playwright-t3.config.ts questions.spec.ts"
```

This test sends real questions from the input, verifies response IDs and displayed answers, and attaches request/response evidence. It assumes the bundled Gather Folder reference; set `E2E_QA_EXPECTED` for a different configured reference answer. Activity OAuth approval is not required for this question test.

On 2026-12-07 JST, the helper completed the real local T3 OAuth flow with read-only approval and returned a real active-provider sample. This verifies the local integration; each teammate must start and approve their own helper.

For the opt-in browser check, leave the approved helper and a real T3 provider run active, then run:

```powershell
corepack pnpm --filter @t3-gather/firestore rules:build:emulator
corepack pnpm --filter @t3-gather/firestore exec firebase emulators:exec --project demo-t3-gather --only auth,firestore,database "corepack pnpm --filter @t3-gather/client exec playwright test --config playwright-t3.config.ts t3-link.spec.ts"
```

This uses Google-emulator Gather accounts with the real local T3 helper. It checks teammate activity sharing, actual elapsed-time farm rewards, and disconnect propagation. It is excluded from ordinary CI because a CI runner has no approved local T3 instance.
