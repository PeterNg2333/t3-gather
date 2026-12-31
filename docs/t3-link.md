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

## Shared Agent (Windows MXC & macOS Seatbelt Isolation)

A host teammate can share one read-only folder with allowlisted teammates through the **Shared Agent** sidebar panel. The host computer runs an isolated native Codex provider (`gather-codex-isolated`) under Windows MXC or macOS Seatbelt. On macOS, the host can run an isolated Claude Code provider (`gather-claude-isolated`) instead. Teammates do not need local host setup to ask questions.

### Set Up the Host Computer

1. Prepare a shared folder with `prompt.md`, `scope.json`, optional `skills/*.md`, and listed `files/*`. A sample folder exists at `apps/t3-link/shared-agent/sample/`.
2. Run the isolation setup command to configure OS-level isolation (Windows MXC or macOS Seatbelt) and register `gather-codex-isolated` in T3:

```powershell
pnpm --filter @t3-gather/t3-link run setup:shared-agent -- "/path/to/shared-folder"
```

3. Verify OS-level isolation before sharing:

```powershell
pnpm --filter @t3-gather/t3-link run check:isolation
```

4. Set `GATHER_SHARED_AGENT_FOLDER` in `apps/t3-link/.env.local` to the same folder path, then start `pnpm t3-link`.

| Setting                       | Purpose                                                               |
| ----------------------------- | --------------------------------------------------------------------- |
| `GATHER_SHARED_AGENT_FOLDER`  | Absolute path of the isolated shared folder. Leave empty to disable.  |
| `GATHER_SHARED_AGENT_PROVIDER` | Host agent: `codex` (default) or `claude` (macOS only). |
| `GATHER_SHARED_AGENT_MODEL`   | Optional model slug. Default: `gpt-6-luna` for Codex, `claude-opus-5-5` for Claude. |
| `GATHER_CLAUDE_API_KEY_FILE`  | Optional path of the Claude API key file. Default: `claude-api-key` in the state folder. |
| `GATHER_SHARED_AGENT_RPM`     | Optional per-caller requests per minute cap (1 to 60). Default: `10`. |
| `GATHER_SHARED_AGENT_RPD`     | Optional per-caller requests per day cap (1 to 500). Default: `60`.   |

### Use Claude Code as the Host Agent (macOS)

Claude Code answers the questions of other people here. Anthropic does not permit Free, Pro, Max, or Ultra sign-ins for this purpose. The host must use a Claude Console API key. Anthropic bills each question to the owner of that key.

1. Install the native Claude Code program.
2. Create an API key in the Claude Console. Set a monthly spend limit for its workspace.
3. Create the state folder, then save the key in a file that only you can read:

```bash
mkdir -p "$HOME/Library/Application Support/T3 Gather/folder-agent"
(umask 077; pbpaste > "$HOME/Library/Application Support/T3 Gather/folder-agent/claude-api-key")
```

4. Set `GATHER_SHARED_AGENT_PROVIDER=claude` and `GATHER_SHARED_AGENT_FOLDER` in `apps/t3-link/.env.local`.
5. Add the shared folder to T3 as a project:

```bash
t3 project add "/path/to/shared-folder"
```

6. Run the setup command to register `gather-claude-isolated` in T3:

```bash
pnpm --filter @t3-gather/t3-link run setup:shared-agent:claude "/path/to/shared-folder"
```

7. Verify the isolation. This command uses a simulated Claude API and does not use credit:

```bash
pnpm --filter @t3-gather/t3-link run check:isolation:claude
```

8. Start `pnpm t3-link`.

If you change a shared file, run the setup command again. The guard connects directly to the Claude API on port 443. It does not use proxy settings.

### Share and Ask in Gather

1. On the host computer, open **Shared Agent** in the sidebar.
2. Optional: select one teammate in **Allowed teammate account** to restrict access.
3. Click **Share this PC's agent** and copy the generated `#shared-agent?...` invite link.
4. Send the link to the teammate.
5. The teammate opens the link or pastes it into **Shared Agent** and sends a question.
6. Gather encrypts each turn end-to-end (ECDH P-256 + HKDF-SHA256 + AES-GCM-256) over the allowlisted RTDB relay.
7. The host keeps one T3 thread per authenticated caller UID and conversation ID in local SQLite.

### Per-Account Grants and Standalone Skill Bridge

Use per-account grants when a teammate wants their own T3 agent to call your Shared Agent without keeping a browser tab open on your computer.

1. Authenticate the host relay once with your Google Gather account:

```powershell
pnpm --filter @t3-gather/t3-link run grant:shared-agent -- login
```

2. Ask the teammate to copy their UID from the **Shared Agent** sidebar.
3. Issue a unique per-account token bound to that teammate's UID:

```powershell
pnpm --filter @t3-gather/t3-link run grant:shared-agent -- add --uid "<teammate-uid>" --label "Teammate"
```

4. Start `pnpm t3-link`. The helper connects to the RTDB relay directly in headless mode.
5. Send the teammate the two-file skill folder `apps/t3-link/shared-agent/client-skill/` (`SKILL.md` and `bridge.ts`), or ask them to download the latest `shared-agent-bridge-v*` assets from GitHub Releases. The skill runs on macOS, Windows, and Linux with Node 22.18 or later and zero npm dependencies.
6. On the teammate's computer, run the printed login command once and approve the Google sign-in prompt in Gather:

```powershell
node bridge.ts login --url "<relay-url>" --token "<personal-token>"
```

7. Connect the teammate's T3 Code using any of three modes:
   - **Skill CLI:** Call `node bridge.ts ask "<question>"` through `SKILL.md`.
   - **Native ACP provider:** Add a Local ACP command in T3 Code (**Settings → Providers → Add provider → Show more**) with command `node` and args `<path>/bridge.ts` and `acp`.
   - **Native MCP tool:** Register `node <path>/bridge.ts mcp` as a stdio MCP server exposing `ask_shared_agent`.
8. Teammates can check GitHub Releases for newer bridge versions and apply SHA-256-verified updates:

```powershell
node bridge.ts check-update
node bridge.ts update
```

9. Inspect who called your Shared Agent (caller summary, timestamps, and outcomes) on the host computer:

```powershell
pnpm --filter @t3-gather/t3-link run grant:shared-agent -- log --limit 20
```

10. Revoke an individual teammate grant at any time without affecting other teammates:

```powershell
pnpm --filter @t3-gather/t3-link run grant:shared-agent -- revoke "<grant-id-or-uid>"
```

### Security Boundaries

- The helper refuses to run without verified OS isolation (Windows MXC or macOS Seatbelt), matching file hashes, and the registered `gather-codex-isolated` or `gather-claude-isolated` guard.
- The guard strips T3 full-access overrides and disables shell, network, plugins, apps, and MCP tools.
- The Claude guard sends only text to Claude Code and starts it with no tools. It stops the session if Claude Code reports a tool.
- Claude Code can expand `@path` file mentions when it has no tools. The guard disables these mentions. Seatbelt also blocks all files outside the private folder of the agent.
- The Claude sandbox cannot start other programs or connect to local ports. It can connect only to port 443 on other computers.
- Headless grants enforce four checks: Google Firebase Auth (`$from === auth.uid`), the host's per-account UID allowlist, the teammate's revocable token mixed into HKDF, and AES-GCM-256 end-to-end encryption.
- Every listed file in `scope.json` is readable by callers. Put only team-safe documents in the shared folder.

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
