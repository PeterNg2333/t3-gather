# T3 agent bridge

This standalone Node.js proof of concept sends a text question to a supervised T3 Desktop thread on the same PC and returns the reply. It listens on `127.0.0.1:8792`. Run it on the PC that hosts the agent. A browser using Firebase for a shared chat room can connect directly to Firebase.

## Prepare the agent PC

Install Node.js 22.16 or later and open the repository as a project in T3 Desktop. Run the following in PowerShell at the repository root:

```powershell
npm.cmd --prefix poc/t3-bridge ci --ignore-scripts --no-audit --no-fund
npm.cmd --prefix poc/t3-bridge/provider ci --ignore-scripts --no-audit --no-fund
(Get-Command node.exe).Source
(Resolve-Path poc/t3-bridge/provider/agent.mjs).Path
```

In T3 Desktop, add a **Local ACP command** provider with instance ID `gather-text-only`. Use the first printed path as the executable and the second as its only argument. The included provider expects a running OpenAI-compatible local model endpoint at `http://127.0.0.1:8794/v1/chat/completions` with model ID `gather-text`. For an existing compatible endpoint on a different loopback port, set `GATHER_TEXT_MODEL_URL` in the provider environment.

## Start and authorize

With T3 Desktop and the local model running, start the bridge from the repository root:

```powershell
$env:GATHER_T3_PROJECT_PATH = (Get-Location).Path
$env:GATHER_T3_BOT_PROVIDER_INSTANCE = 'gather-text-only'
$env:GATHER_T3_BOT_MODEL = 'gather-text'
node poc/t3-bridge/server.mjs
```

The default T3 MCP endpoint is `http://127.0.0.1:3773/mcp`. If Desktop uses another port, set `GATHER_T3_MCP_URL` before starting. Leave the bridge terminal open. In a second PowerShell window:

```powershell
Start-Process 'http://127.0.0.1:8792/authorize'
```

Approve **T3 Gather Bridge** with **Supervised** access, then check:

```powershell
Invoke-RestMethod 'http://127.0.0.1:8792/health' | Select-Object host, ready
```

The expected result is the agent PC's hostname and `ready: True`. Send a question to verify model inference. Restarting the bridge clears its approval and chat mappings.
