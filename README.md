# T3 Gather

A React + TypeScript prototype for shared chat and local T3 agents, with a Windows desktop shell and game prototypes.

## Current agent sharing design

Gather uses **Firebase Auth + Realtime Database** to route encrypted questions to a local receiver. The receiver calls a dedicated **native T3 Codex** provider and returns the answer through Firebase. The agent's shared folder is read-only under Windows MXC, and caller/conversation-to-thread mappings persist in local SQLite.

The current implementation lives in [`poc/folder-agent/`](poc/folder-agent/README.md). Start with:

- [Current status, verified results and next steps](poc/folder-agent/STATUS.md)
- [Agent setup, folder configuration and conversation IDs](poc/folder-agent/README.md)
- [Native Codex question-and-answer results](poc/folder-agent/demo/codex/report.md)

The Gather UI is connected to the isolated receiver and deployed at [Firebase Hosting](https://t3-gather-daddc576.web.app/). Production Firebase questions have been verified from both the local UI and hosted sender, including follow-up memory. Local page refresh and new-conversation checks also passed. Two physical PCs have not yet been verified with this version.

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

The preview opens at `http://127.0.0.1:8787/`. React code lives in [`web/src/`](web/src/); built files go to `web/dist/`.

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
firebase deploy --only hosting --project t3-gather-daddc576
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

[Play Starship](https://t3-gather-daddc576.web.app/?game=starship) or use `?game=starship` on a local build. The current prototype includes Cross Star's ten stages and boss, one Ocean Star encounter, battle/capture/evolution, local saves and the JST daily clear rule. White Planet and the broader Farm design remain planned work.

- [Mini-games plan](docs/game-design/PLAN.md)
- [Historical source references](docs/game-design/HISTORICAL-REFERENCES.md)
- [Starship battle art](docs/game-design/BATTLE-ART.md)
