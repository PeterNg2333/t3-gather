# Gather Agent (Standalone Encrypted T3 Agent Bridge)

Gather Agent connects T3 Code agents across teammate computers. It is independent of `apps/t3-link`. Neither the host nor the caller clones `t3-gather` or runs `pnpm t3-link`.

T3 Gather acts only as the Google identity gatekeeper and blind encrypted relay server. All conversations, ACP providers, MCP tools, and execution approvals run inside T3 Code.

## Architecture and Security Boundaries

Gather Agent enforces five security layers:

1. **Google identity at the relay edge:** Firebase RTDB rules require an allowlisted Google account (`$from === auth.uid`). A leaked token cannot be used by another account.
2. **End-to-end encryption:** Every turn uses ephemeral ECDH P-256 keys, HKDF-SHA256 with the caller's revocable token, and AES-GCM-256. Firebase never sees plaintext questions, status messages, or answers.
3. **OS folder sandbox:** macOS Seatbelt and Windows MXC deny all reads and writes outside the shared folder (`:root = deny`, `:tmpdir = deny`), keep `prompt.md` and `scope.json` read-only, and disable network access (`network = false`).
4. **Dual permission modes:** Hosts default to `read-only`. Hosts can opt into `supervised` mode per folder and per teammate grant. Effective mode is the stricter of the folder mode and the grant mode.
5. **Fail-closed one-time T3 Code approval (`supervised` mode):** Every file edit or shell command pauses and prompts the host user natively in T3 Code. The guard rejects any turn not in `Supervised` (`approval-required`) mode and strips session-wide approvals (`acceptForSession` and execpolicy amendments).

## Install the Standalone Skill

Install Node 22.18 or later. Download `gather-agent.tar.gz` into `~/.agents/skills/gather-agent`.

macOS / Linux:

```bash
mkdir -p ~/.agents/skills/gather-agent && cd ~/.agents/skills/gather-agent
curl -fsSLO https://github.com/PeterNg2333/t3-gather/releases/latest/download/gather-agent.tar.gz
tar -xzf gather-agent.tar.gz && rm gather-agent.tar.gz
```

Windows (PowerShell):

```powershell
$dir = "$HOME\.agents\skills\gather-agent"; New-Item -ItemType Directory -Force $dir | Out-Null
Invoke-WebRequest https://github.com/PeterNg2333/t3-gather/releases/latest/download/gather-agent.tar.gz -OutFile "$dir\gather-agent.tar.gz"
tar -xzf "$dir\gather-agent.tar.gz" -C $dir; Remove-Item "$dir\gather-agent.tar.gz"
```

## Expose a Folder on macOS or Windows (Host)

Host isolation requires macOS Seatbelt or Windows MXC, T3 Code, and signed-in Codex CLI (`codex login`). On macOS with Keychain-only sign-in, run `codex -c cli_auth_credentials_store=file login` once so `auth.json` exists.

1. Run the single setup command. It discovers safe files, builds the OS sandbox, locks the T3 project to `Supervised` mode, verifies isolation, completes Google sign-in, and starts the relay:

```bash
node ~/.agents/skills/gather-agent/cli.ts host setup "/path/to/shared-folder" --start
```

Pass `--mode supervised` to allow host-approved edits and commands inside that folder. Pass `--allow "<uid>:<name>"` to issue a teammate invite during setup.

2. Add teammates, inspect call logs, or revoke access at any time:

```bash
node ~/.agents/skills/gather-agent/cli.ts host grant add --uid "<teammate-uid>" --label "Simpo" --mode read-only
node ~/.agents/skills/gather-agent/cli.ts host log --limit 20
node ~/.agents/skills/gather-agent/cli.ts host grant revoke "<grant-id-or-uid>"
```

## Connect a Caller T3 Code (macOS, Windows, Linux)

1. Open T3 Gather and copy your Google UID from the Shared Agent panel. Send your UID to the host.
2. Run the single connect command printed by the host and approve in your browser:

```bash
node ~/.agents/skills/gather-agent/cli.ts connect --peer "peter" --url "<relay-url>" --token "<token>"
```

This signs in with Google and registers `Gather Agent (peter)` automatically as a native Local ACP Provider in T3 Code. Open a new T3 Code thread and select that provider.

To also expose `ask_shared_agent` and `list_shared_agents` as native MCP tools, register a stdio MCP server with command `node` and args `["<skill-dir>/cli.ts", "mcp"]`.

## Check for Updates and Update

Verify SHA-256 checksums against `SHA256SUMS.txt` before replacing local files:

```bash
node ~/.agents/skills/gather-agent/cli.ts check-update
node ~/.agents/skills/gather-agent/cli.ts update
```
