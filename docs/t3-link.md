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
3. Approve **Read only** directly in T3. The helper requests `orchestration:read` and needs access to `t3_thread_list` only; it never invokes launch, send, or thread-content tools.
4. Return to Gather. The status updates on the next poll, within approximately 15 seconds. If the browser asks for access to the local network, allow it for Gather so the page can reach the helper.

An opt-in preference is stored per signed-in Gather user on that browser. Later visits resume polling without opening another approval tab. **Disconnect** removes that preference and stops sharing immediately. It leaves the helper's current approval available to other Gather tabs on this computer. Close the helper to discard its in-memory credentials and require a fresh approval next time.

## Data and failure behavior

The helper calls `t3_thread_list` with all projects, subagents, and the `starting` and `running` status filters. It returns only:

```json
{ "active": true, "at": 1796590000000 }
```

The web page receives no thread names, project identifiers, messages, authorization codes, or MCP tokens. OAuth client information, tokens, PKCE verifier, and callback state stay in the helper process memory. Callback state is single use and expires after five minutes.

The helper rejects unexpected Host and Origin headers, permits only the production Gather sites and the documented local development ports, and disables caching. Its activity endpoint accepts only GET and its CORS preflight. The only other routes are explicit approval and its callback.

Gather emits `t3:activity` with the actual sample and stops activity on an unavailable helper, revoked approval, stale response, disconnect, sign-out, or disposal. Samples older than 30 seconds are rejected. An approval problem returns `APPROVAL_REQUIRED`; a running helper that cannot reach T3 returns `UNAVAILABLE`. A stopped helper is shown as unavailable in Gather. Short runs entirely between polls may be missed.

The kernel handles teammate presence sharing and QQ Farm consumes the resulting activity intervals. The local plugin contains no Firebase access or gameplay logic.

## Verification

```powershell
corepack pnpm --filter @t3-gather/t3-link test
corepack pnpm --filter @t3-gather/client exec vitest run --project unit tests/plugins/t3-link
```

The tests inject MCP status and OAuth results, exercise real loopback HTTP requests, and cover origin and host rejection, aggregate-only responses, revoked approval, stale data, opt-in persistence, and sign-out cancellation. They do not stand in for a live T3 approval.

On 2026-12-07 JST, the helper completed the real local T3 OAuth flow with read-only approval and returned a real active-provider sample. This verifies the local integration; each teammate must start and approve their own helper.

For the opt-in browser check, leave the approved helper and a real T3 provider run active, then run:

```powershell
corepack pnpm --filter @t3-gather/firestore rules:build:emulator
corepack pnpm --filter @t3-gather/firestore exec firebase emulators:exec --project demo-t3-gather --only auth,firestore,database "corepack pnpm --filter @t3-gather/client exec playwright test --config playwright-t3.config.ts"
```

This uses Google-emulator Gather accounts with the real local T3 helper. It checks teammate activity sharing, actual elapsed-time farm rewards, and disconnect propagation. It is excluded from ordinary CI because a CI runner has no approved local T3 instance.
