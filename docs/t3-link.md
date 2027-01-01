# Link to T3

Link to T3 shares an aggregate activity flag from the T3 instance on the same computer and optionally answers `@T3` and `@agent` questions from the unified chat composer. A T3 thread must be `starting` or `running` to count as active work—an open app, idle thread, queued task, or approval wait does not count.

## Start the Local Helper

From the repository root, with Node 22.16 or later and pnpm 10:

```powershell
pnpm install --frozen-lockfile
Copy-Item apps/t3-link/.env.example apps/t3-link/.env.local
```

Set `GATHER_T3_MCP_URL` in `apps/t3-link/.env.local` to this computer's local T3 `/mcp` endpoint, then start the helper:

```powershell
pnpm t3-link
```

The example uses `http://127.0.0.1:3773/mcp`. Verify the port in your local T3 configuration rather than assuming every computer uses the default. Only loopback HTTP(S) URLs ending exactly in `/mcp` are accepted. Missing configuration returns `NOT_CONFIGURED`; the helper never substitutes demo activity.

The helper listens only on `http://127.0.0.1:17879` and does not start automatically with Gather.

## Approve and Connect

1. Sign in to Gather and open **Link to T3** from Settings/dock.
2. Click **Connect**. A separate tab opens the local helper and starts the MCP SDK OAuth flow.
3. Approve **Read only** in T3. The activity connection requests `orchestration:read` and calls only `t3_thread_list`.
4. Return to Gather. Status updates on the next poll (within ~30 seconds). Allow local-network access if prompted by the browser.

An opt-in preference is stored per signed-in Gather user in that browser. **Disconnect** clears the preference and stops sharing immediately while leaving the helper's approval available to other tabs on the same computer. Stop the helper process to discard in-memory credentials.

## Data & Failure Behavior

The helper calls `t3_thread_list` filtered to `starting` and `running` threads and returns only:

```json
{ "active": true, "at": 1796590000000 }
```

No thread names, project IDs, messages, authorization codes, or MCP tokens are returned. OAuth client data, tokens, PKCE verifier, and single-use callback state (5-minute TTL) remain strictly in helper memory.

The helper validates `Host` and `Origin` headers (permitting only production Gather origins and documented local dev ports), disables caching, and exposes only explicit routes for activity polling, OAuth approval/callback, and optional Q&A.

Gather polls every 30 seconds and emits `t3:activity`. It clears active status on an unavailable helper, revoked approval (`APPROVAL_REQUIRED`), stale response (> 90 s old), disconnect, sign-out, or disposal. The kernel shares presence status in People. The `t3-link` plugin has no direct Firebase or gameplay code.

## Questions from the Unified Input

Focus or open the chat input in the Gather bar and type `@` to choose `general`, a teammate, `T3`, or `agent`. Arrow keys and Enter select a recipient; Enter sends; Shift+Enter inserts a newline; IME composition does not trigger send. Assistant replies appear on the translucent card above the input and are never posted to team chat or written to Firebase.

Configure optional Q&A targets in `apps/t3-link/.env.local`, then restart the helper:

| Setting                | Purpose                                                                            |
| ---------------------- | ---------------------------------------------------------------------------------- |
| `GATHER_T3_THREAD_ID`  | ID of one existing local T3 conversation. Leave empty to disable `@T3`.            |
| `GATHER_ACP_COMMAND`   | Executable for an installed ACP-compatible agent. Leave empty to disable `@agent`. |
| `GATHER_ACP_ARGS_JSON` | JSON array of command arguments, for example `["C:/agents/agent.mjs"]`.            |
| `GATHER_ACP_CWD`       | Absolute working directory passed to the agent and ACP session.                    |

- **`@T3`** invokes the installed `t3 thread send --json --wait` CLI with the question on stdin and returns the completed text answer from the configured conversation. Choose an idle conversation dedicated to Gather questions.
- **`@agent`** spawns the configured executable directly, negotiates ACP, starts a fresh session per question, and collects `agent_message_chunk` notifications. It advertises no filesystem or terminal client capabilities, passes no MCP servers, and declines ACP permission requests. Note that these are protocol restrictions, not an OS sandbox: the configured agent still runs with its own local process permissions and pre-configured authentication. On Windows, configure a real executable (such as `node.exe` with the script path in `GATHER_ACP_ARGS_JSON`) rather than a `.cmd` launcher.

`GET /qa/config` returns `{ "t3": boolean, "agent": boolean }`. `POST /qa/ask` accepts `{ "id", "target": "t3" | "agent", "text" }` with a 2,000-character question cap and 16 KB body limit. Concurrent requests to the same target return `BUSY`, the latest 100 request IDs are deduplicated in memory, replies are capped at 64,000 characters, and sign-out/cancellation aborts the helper request (terminating any active ACP child process).

## Effects from the Unified Input (`/ai`)

Type `/ai` and a short description in the input to play a visual effect. Example: `/ai fireworks over the cafe`. Your own T3 Code designs the effect. You must link T3 to create an effect.

Everyone in the lobby sees your effect at your position. Teammates do not need Link to T3 to watch effects.

### Limits and Settings

- You can cast one effect every 60 seconds and 20 effects each UTC day. Firebase rules enforce both limits with the server time. The chat card shows the time to the next effect.
- An effect lasts at most 10 seconds. A teammate who joins in the middle sees the rest of it.
- Open **Effects** in the dock to select **Reduce flashing and shaking** or **Hide effects from others**. Gather keeps these choices on this device for your account. The first value of **Reduce flashing and shaking** follows your system setting.
- Effects share one particle limit. Gather uses fewer particles when the frame rate is low, and it shows at most one screen flash every 400 ms.
- Firebase stores only the finished effect data. It does not store your description.

### Set Up Effect Generation

1. Create an empty folder on your computer. Add it to T3 as a project.
2. Set `GATHER_T3_GEN_PROJECT` in `apps/t3-link/.env.local` to that folder.
3. Restart the helper with `pnpm t3-link`.
4. Connect and approve Link to T3 as described above.

The helper starts a new T3 thread in that project for each request. This keeps generation requests out of your normal threads. Do not use the `@T3` question thread for this.

| Setting                   | Purpose                                                                                    |
| ------------------------- | ------------------------------------------------------------------------------------------ |
| `GATHER_T3_GEN_PROJECT`   | Folder of the empty generation project. Recommended.                                       |
| `GATHER_T3_GEN_THREAD_ID` | One idle T3 thread for generation. Use it only if you cannot set a project. Context grows. |
| `GATHER_T3_GEN_PROVIDER`  | Optional provider ID. Set it together with `GATHER_T3_GEN_MODEL`.                          |
| `GATHER_T3_GEN_MODEL`     | Optional model name. A fast model gives quicker results.                                   |

### How a Request Works

- Gather sends your description to the local helper. The helper sends it to T3 with the instruction file `apps/t3-link/prompts/fx-generator.v1.md` and the JSON Schema `apps/t3-link/schemas/effect-spec.v1.json`.
- T3 returns data only. Gather checks every field, limits every number, and draws the effect with built-in drawing pieces. Gather never runs code from the reply.
- If the reply is not valid, Gather asks once more. If the second reply is not valid, Gather shows an error.
- Each attempt waits at most 95 seconds. Select **Cancel** to stop waiting. Cancel does not stop a T3 run that already started.
- Gather does not store your description or the T3 conversation in Firebase.

`GET /gen/config` returns `{ "protocol": 1, "effect": boolean, "skill": boolean }`. `POST /gen/ask` accepts `{ "id", "kind", "prompt", "attempt", "repairHints" }` with a 280-character prompt cap and a 4 KB body limit. The helper runs one generation at a time and returns `BUSY` for a second request.

If you reduce motion in your system settings, Gather skips screen shake and screen flash, and lowers the glow of effects.

## Skills from the Unified Input (`/skill`)

Type `/skill` and a short description. Example: `/skill a ring of frost that slows nearby players`. Your own T3 Code designs the skill. You must link T3 to make a skill. Use the same setup as for `/ai`.

1. Gather shows a preview and plays it on your avatar. The card shows the name, the rarity, the numbers, and the flavour text.
2. Select **Save** to keep the skill. Select **Reroll** to ask T3 again with the same description. Select **Discard** to stop.
3. Press **4** in the lobby to cast your saved skill. Teammates see the cast. In the Arena, a cast from an Arena player can hit other Arena players (see below). Outside the Arena a cast is only a visual show.

| Rule                | Value                                                             |
| ------------------- | ----------------------------------------------------------------- |
| Save cooldown       | 10 minutes after each save. Firebase rules check the server time. |
| Reroll and Discard  | They do not start the cooldown.                                   |
| Cast cooldown       | 4 to 20 seconds. The skill sets it.                               |
| Skills you can keep | One. A new save replaces the old one.                             |

Gather limits every skill with a power budget. Power is `damage x hits x area / 4`, plus the cost of the status effect. A skill must have power of 120 or less. It must also have power of at most 8 for each second of its cooldown. Total damage (`damage x hits`) is at most 60. The cooldown must be at least two times the status duration, so a status cannot stay on a player all the time. If T3 makes a stronger skill, Gather tones it down to fit and shows "Toned down to fit the Arena power limit". A request such as "instant kill" becomes the strongest skill that fits, with a longer cooldown.

### Skills in the Arena

- The player who is hit does the maths on their own computer. Only Arena players with HP can hit, and only Arena players can be hit. The skill must start inside the Arena.
- Shapes: `single` is a thin line of sight. `line` is one tile wide. `cone` is 30 degrees to each side. `circle` is centred at the end of the range. Walls stop the reach.
- A skill hits `hits` times, `tickMs` apart, after `castMs`. Each hit removes `damage` HP. HP never goes below 0. The status effect applies once for each cast, on the first hit that lands.
- The caster and the viewers see a ground marker for the hit area (circle, cone, line or single). The effect flies or lands where the hit area is. A knockback pushes the target up to `magnitude` tiles.
- A defence or buff skill acts on you when you cast it. **Shield** absorbs damage. **Guard** cuts damage by a percentage. **Haste** and **Slow** change your speed. **Freeze** stops you like a snowball. **Silence** blocks your skill casts. **Knockback** pushes you away from the caster. Active effects show in the **Arena** panel.
- A player who sends casts faster than the skill cooldown is ignored. A cast with a time from the future is ignored.
- Hide effects from others (in the Effects panel) hides the show, but it does not stop the damage.

Firebase stores only the finished skill data (at most 5 KB) in `skills/{your user id}`. It does not store your description. Firestore rules let any allowlisted teammate read `skills/{uid}` so viewers can render casts. The Gather client fetches a teammate's skill document only when it sees their cast, and keeps the result in a local cache (`gather:fx-skills`, last 64 skills) for each skill revision. A new revision causes one new read.

## T3 Agents Directory (Zero-Trust)

The **T3 Agents** sidebar lists public pairing cards for standalone `t3-agent` hosts. Gather acts only as a public directory. Gather does not store private keys, OAuth tokens, static grant secrets, prompts, or replies.

### Publish a Public Agent Card

1. Run `t3-agent host setup` on your host computer to create a `t3p1:...` public pairing code.
2. Open **T3 Agents** from the Gather sidebar.
3. Paste the `t3p1:...` host code into **Publish my public agent card**.
4. Verify the short fingerprint (`XXXX-XXXX`), then select **Publish card**.
5. Select **Hide my card** at any time to clear your public code from the directory.

### Connect to a Teammate Agent

1. Open **T3 Agents** from the Gather sidebar.
2. Find the teammate card and select **Copy T3 prompt** or **Copy CLI**.
3. Paste the prompt into your local T3 Code window (with the `t3-agent` skill) to pair over end-to-end encryption.
4. Confirm the 8-character short fingerprint with the host teammate before they approve your device.

### Security Boundaries

- Each card stores only one validated `t3p1:` public pairing code in an owner-only partitioned Firestore room (`t3-agent-directory__lobby__parts`, maximum 50 cards).
- Firestore rules let each allowlisted user write only their own card (`partKey == request.auth.uid`).
- The client blocks legacy `#shared-agent?...` links, extra JSON fields, secrets, and non-host pairing codes on both publish and read.
- The client recomputes every card fingerprint locally with SHA-256 before rendering.
- All encrypted agent traffic runs directly between local T3 Code and the standalone `t3-agent` relay. Gather never proxies agent conversations.

## Verification

Unit tests (included in `pnpm test`):

```powershell
pnpm --filter @t3-gather/t3-link test
pnpm --filter @t3-gather/client exec vitest run --project unit tests/plugins/t3-link
```

These cover origin/host rejection, aggregate-only responses, revoked approval, stale data, opt-in persistence, Q&A limits/deduplication/concurrency, an actual ACP fixture subprocess, and sign-out cancellation.

Opt-in live E2E tests (excluded from CI because runners have no local T3 instance):

```powershell
# Live @T3 / @agent question test (requires configured helper and running model/T3; set E2E_QA_EXPECTED as needed)
pnpm --filter @t3-gather/firestore rules:build:emulator
pnpm --filter @t3-gather/firestore exec firebase emulators:exec --project demo-t3-gather --only auth,firestore,database "pnpm --filter @t3-gather/client exec playwright test --config playwright-t3.config.ts questions.spec.ts"

# Live activity presence test (requires approved helper and active T3 run)
pnpm --filter @t3-gather/firestore rules:build:emulator
pnpm --filter @t3-gather/firestore exec firebase emulators:exec --project demo-t3-gather --only auth,firestore,database "pnpm --filter @t3-gather/client exec playwright test --config playwright-t3.config.ts t3-link.spec.ts"
```
