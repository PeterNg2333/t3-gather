# T3 Gather

A React + TypeScript team workspace with online teammates, direct chat, game invitations, local T3 agents, and discoverable game plugins.

> **Next phase:** See [Production plan](docs/PLAN.md) for archiving the PoCs into `poc/`, resetting to a minimal base structure, and the implementation sequence.

## Team and game PoC

Sign in to Gather to see teammates and their current activity. Select a teammate to chat, visit their garden, or send a game invitation. Accepted invitations open inside Gather. Each browser tab has its own presence connection.

Garden includes six plots, three crops, growth while the app is closed, harvesting, selling, and visits with one crop taken per visitor per planting. Farm saves and competing actions use Firebase RTDB transactions.

Garden runs as a Phaser Canvas/WebGL scene with clickable isometric plots, a tool HUD, and in-game seed, basket and friend panels. The scene layout keeps Gather's team tools in a drawer. Other game plugins can use the same Phaser host and database room service.

Games export `web/src/games/<name>/plugin.ts`. The core discovers them automatically and supplies the authenticated player, directory, invitations, and a shared database room API. Game views own their state and rules. See [Game plugins](docs/GAME-PLUGINS.md) for the contract, multiplayer example, and emulator check.

## Current agent sharing design

Gather uses **Firebase Auth + Realtime Database** to route encrypted questions to a local receiver. The receiver calls a dedicated **native T3 Codex** provider and returns the answer through Firebase. The agent's shared folder is read-only under Windows MXC, and caller/conversation-to-thread mappings persist in local SQLite.

The current implementation lives in [`poc/folder-agent/`](poc/folder-agent/README.md). Start with:

- [Verified PoC status and results](poc/folder-agent/STATUS.md)
- [Agent setup, folder configuration and conversation IDs](poc/folder-agent/README.md)
- [Native Codex question-and-answer results](poc/folder-agent/demo/codex/report.md)

The agent-sharing release was deployed at [Firebase Hosting](https://t3-gather-daddc576.web.app/). Production Firebase questions have been verified from both the local UI and hosted sender, including follow-up memory. Local page refresh and new-conversation checks also passed. The team lobby and farm additions require a new web and database-rules deployment.

## Run the local app

Requires Node.js 22.16 or later and Corepack. From the repository root:

```powershell
corepack pnpm install --frozen-lockfile
corepack pnpm dev
```

For a production build and local preview:

```powershell
corepack pnpm build
corepack pnpm start
```

The preview opens at `http://127.0.0.1:8787/`. These commands use the Firebase-backed Gather shell and `web/.env.firebase.local`. React code lives in [`web/src/`](web/src/); built files go to `web/dist/`.

To use T3 Desktop, run `t3 app .` and import the actions from [`t3.json`](t3.json) under **Settings → Projects → Actions**. Run **Install Dependencies**, **Build T3 Gather**, then **Open T3 Gather**.

The Firebase page can be built with `corepack pnpm firebase:build` and served locally with `corepack pnpm firebase:local` at `http://127.0.0.1:8796/`. Sign in and select **Share this PC’s agent**, then use the generated invite on the sender. Keep the local sharing page open. [Full instructions](poc/folder-agent/README.md#use-the-gather-ui-with-production-firebase).

## Verify and release

```powershell
corepack pnpm test
npm.cmd --prefix poc/folder-agent ci --ignore-scripts --no-audit --no-fund
npm.cmd --prefix poc/folder-agent test
corepack pnpm check
corepack pnpm build
```

Firebase Hosting is deployed manually; this repository currently has no GitHub Actions deployment workflow. After committing the intended changes, build from a clean checkout and verify before publishing:

```powershell
corepack pnpm firebase:build
corepack pnpm firebase:verify
firebase deploy --only database,hosting --project t3-gather-daddc576
corepack pnpm firebase:verify https://t3-gather-daddc576.web.app
```

The build emits `/version.json` with the Git SHA, tree, public configuration hash and built-file hashes. Verification rejects an uncommitted/stale build and checks every deployed file against the local release snapshot. Local environment files, generated art/review output, credentials and databases remain outside Git.

## Build the Windows app

Requires the .NET 10 SDK. The desktop shell uses the Microsoft Edge WebView2 Runtime.

```powershell
corepack pnpm build
dotnet publish desktop/T3Gather.Desktop.csproj -c Release -r win-x64 --self-contained -p:PublishSingleFile=true -p:IncludeNativeLibrariesForSelfExtract=true -o desktop/dist/win-x64
```

Run `T3Gather.exe` from the published folder and keep `site/` beside it. To create the Start menu shortcut:

```powershell
.\desktop\New-Shortcut.ps1 -Executable .\desktop\dist\win-x64\T3Gather.exe
```

## Game design

Open Garden, Gomoku, or Starship from Gather's Games navigation. `?game=farm`, `?game=gomoku`, and `?game=starship` also open through the signed-in Gather shell. Garden and Gomoku persist shared state in RTDB. Starship includes ten playable planets and classic bosses through Cassius, battle/capture/evolution, local saves, and the JST daily clear rule.

- [Production plan](docs/PLAN.md)
- [Game plugins](docs/GAME-PLUGINS.md)
- [Historical source references](docs/game-design/HISTORICAL-REFERENCES.md)
- [Starship battle art](docs/game-design/BATTLE-ART.md)
