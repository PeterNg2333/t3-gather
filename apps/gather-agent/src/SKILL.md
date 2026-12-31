---
name: gather-agent
description: Connect T3 Code agents over the T3 Gather encrypted relay with Google identity verification, OS folder sandboxing, and T3 Code host approval.
---

# Gather Agent Skill

Use this skill to share one isolated folder from your T3 Code (Host) or connect your T3 Code to a teammate's isolated agent (Caller). It runs on macOS and Windows with Node 22.18 or later and zero npm dependencies. It does not require `t3-link` or a clone of `t3-gather`.

T3 Gather acts only as the Google identity gatekeeper and blind encrypted relay server. All conversations, ACP providers, MCP tools, and execution approvals run natively inside T3 Code.

## 1. Install Skill (One Command)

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

## 2. Host Setup (Expose a Folder — macOS Seatbelt & Windows MXC)

Prerequisites: Node 22.18+, T3 Code, and signed-in Codex CLI (`codex login`; on macOS with Keychain-only sign-in, run `codex -c cli_auth_credentials_store=file login` once so `auth.json` exists).

Run one setup command. It auto-discovers safe files, configures the OS sandbox, locks the folder's T3 project to `Supervised` mode, verifies isolation, runs Google sign-in, optionally grants teammates, and starts listening:

```bash
node ~/.agents/skills/gather-agent/cli.ts host setup "/path/to/shared-folder" --start
```

Options:

- `--mode read-only` (default) or `--mode supervised` (read inside folder; every edit or shell command pauses for one-time host approval in T3 Code inside a network-disabled OS sandbox).
- `--allow "<teammate-uid>:<name>"` (repeatable) to issue per-account invites during setup.

Manage teammates or inspect calls at any time:

```bash
node ~/.agents/skills/gather-agent/cli.ts host grant add --uid "<teammate-uid>" --label "Simpo" --mode read-only
node ~/.agents/skills/gather-agent/cli.ts host log --limit 20
node ~/.agents/skills/gather-agent/cli.ts host grant revoke "<grant-id-or-uid>"
node ~/.agents/skills/gather-agent/cli.ts host start
```

## 3. Caller Setup (Connect Your T3 Code — macOS, Windows, Linux)

1. Open T3 Gather, copy your Google UID from the Shared Agent panel, and send it to the host.
2. Run the single connect command sent by the host and approve in your browser:

```bash
node ~/.agents/skills/gather-agent/cli.ts connect --peer "peter" --url "<relay-url>" --token "<token>"
```

This signs in with Google and registers `Gather Agent (peter)` automatically as a native Local ACP Provider in T3 Code. Open a new T3 Code thread and pick that provider.

Optional MCP tool mode (so your own coding agent can call teammates via `ask_shared_agent` and `list_shared_agents`): register a stdio MCP server in T3 Code with command `node` and args `["<skill-dir>/cli.ts", "mcp"]` (or ask your T3 Code agent to call `t3_mcp_server_update`).

Optional CLI mode:

```bash
node ~/.agents/skills/gather-agent/cli.ts ask --peer "peter" "Your question"
```

## 4. Security Guarantees

- **Google identity + E2EE:** Firebase verifies every caller's allowlisted Google UID. Requests, approval status notifications, and replies use ECDH P-256, HKDF-SHA256, and AES-GCM-256.
- **OS folder boundary:** macOS Seatbelt and Windows MXC deny reads and writes outside the shared folder (`:root = deny`, `:tmpdir = deny`), protect `prompt.md` and `scope.json` as read-only, and disable network access (`network = false`).
- **One-time T3 Code host approval (`supervised` mode):** Every file edit or command pauses and prompts the host natively in T3 Code. The guard rejects threads not in `Supervised` (`approval-required`) mode and blocks session-wide approvals (`acceptForSession`).

## 5. Check for Updates and Update

Verify SHA-256 checksums against `SHA256SUMS.txt` and update every file atomically:

```bash
node ~/.agents/skills/gather-agent/cli.ts check-update
node ~/.agents/skills/gather-agent/cli.ts update
```
