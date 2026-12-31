---
name: gather-shared-agent
description: Ask a teammate's isolated T3 Gather Shared Agent over end-to-end encrypted relay using your Google account and per-account token.
---

# Gather Shared Agent Skill

Use this skill when the user asks you to consult a teammate's Shared Agent. It runs on macOS, Windows, and Linux with Node 22.18 or later and zero npm dependencies.

## Install from GitHub Releases

Download `bridge.ts` and `SKILL.md` into your global skills directory (for example `~/.agents/skills/gather-shared-agent`).

macOS / Linux:

```bash
mkdir -p ~/.agents/skills/gather-shared-agent && cd ~/.agents/skills/gather-shared-agent
curl -fsSLO https://github.com/PeterNg2333/t3-gather/releases/latest/download/bridge.ts
curl -fsSLO https://github.com/PeterNg2333/t3-gather/releases/latest/download/SKILL.md
```

Windows (PowerShell):

```powershell
$dir = "$HOME\.agents\skills\gather-shared-agent"; New-Item -ItemType Directory -Force $dir | Out-Null
Invoke-WebRequest https://github.com/PeterNg2333/t3-gather/releases/latest/download/bridge.ts -OutFile "$dir\bridge.ts"
Invoke-WebRequest https://github.com/PeterNg2333/t3-gather/releases/latest/download/SKILL.md -OutFile "$dir\SKILL.md"
```

## One-Time Sign-In

Run the login command once with the URL and personal token from the host teammate:

```bash
node <skill-dir>/bridge.ts login --url "<relay-url>" --token "<personal-token>"
```

Approve the Gather browser prompt with your designated Google account. Credentials stay in `~/.gather-shared-agent/config.json` with user-only permissions.

## Asking Questions (Skill CLI Mode)

Run the bridge from the shell:

```bash
node <skill-dir>/bridge.ts ask "Your question here"
```

Add `--new` to start a fresh conversation thread on the host. Add `--json` for structured output.

## Check for Updates and Update

Verify whether a newer GitHub Release exists and update both files with SHA-256 verification:

```bash
node <skill-dir>/bridge.ts check-update
node <skill-dir>/bridge.ts update
```

## Optional Native ACP Mode (T3 Code Provider)

To use the teammate's Shared Agent directly as a native ACP provider in T3 Code, open **Settings → Providers → Add provider → Show more → Local ACP command**:

- **Command:** `node`
- **Args (one per row):** `<absolute-path-to-skill-dir>/bridge.ts` and `acp`

## Optional Native MCP Mode

To expose `ask_shared_agent` as a native MCP tool in T3 Code, register a stdio MCP server:

- **Command:** `node`
- **Args:** `["<absolute-path-to-skill-dir>/bridge.ts", "mcp"]`

## Security Properties

- Google/Firebase Auth verifies your designated account UID on every turn.
- Your personal token is mixed into HKDF-SHA256 with ephemeral ECDH P-256 keys.
- All questions and answers use AES-GCM-256 end-to-end encryption over the relay.
- Updates verify SHA-256 checksums from `SHA256SUMS.txt` before replacing local files.
- The host runs inside a read-only OS sandbox (Windows MXC or macOS Seatbelt) with no shell, network, or MCP tools.
