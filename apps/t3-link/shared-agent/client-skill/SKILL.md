---
name: gather-shared-agent
description: Ask a teammate's isolated T3 Gather Shared Agent over end-to-end encrypted relay using your Google account and per-account token.
---

# Gather Shared Agent Skill

Use this skill when the user asks you to consult a teammate's Shared Agent.

## One-Time Setup (Node 22.18+)

This folder has zero npm dependencies. Run the login command once with the URL and personal token from the host teammate:

```bash
node <skill-dir>/bridge.ts login --url "<relay-url>" --token "<personal-token>"
```

Approve the browser sign-in prompt with your designated Google account. Credentials are saved locally with user-only permissions in `~/.gather-shared-agent/config.json`.

## Asking Questions (Skill CLI Mode)

Run the bridge directly from the shell:

```bash
node <skill-dir>/bridge.ts ask "Your question here"
```

Add `--new` to start a fresh conversation thread on the host. Add `--json` for structured output.

## Optional Native MCP Mode

To expose `ask_shared_agent` as a native MCP tool in T3 Code, register a stdio MCP server:

- **Command:** `node`
- **Args:** `["<absolute-path-to-skill-dir>/bridge.ts", "mcp"]`

## Security Properties

- Google/Firebase Auth verifies your designated account UID on every turn.
- Your personal token is mixed into HKDF-SHA256 with ephemeral ECDH P-256 keys.
- All questions and answers use AES-GCM-256 end-to-end encryption over the relay.
- The host runs inside a read-only Windows MXC sandbox with no shell, network, or MCP tools.
