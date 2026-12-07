# T3 Gather

The lobby, avatar assets, personal base, arena, Farm progression, and update history are documented in [Game systems](docs/game-systems.md).

Custom SVG/PNG avatars and shared office artwork are described in [Custom artwork and actions](docs/custom-artwork-and-actions.md). Type `@` in the chat input to select All, a teammate, T3 or an agent; configure the local integrations with [Link to T3](docs/t3-link.md).

Minimal React 19 + TypeScript + Vite + Firebase workspace for the production build.

- Frontend app: [`apps/client/`](apps/client/)
- Firebase / Firestore rules & indexes: [`apps/firestore/`](apps/firestore/)
- Optional local T3 activity helper: [`apps/t3-link/`](apps/t3-link/) ([setup](docs/t3-link.md))
- Production roadmap: [docs/PLAN.md](docs/PLAN.md)
- Archived prototypes and PoCs: [`poc/`](poc/)

## Development

```powershell
corepack pnpm install
corepack pnpm dev
```

## Local development with emulators

Requires **Node >= 22.16.0** and **Java 21+** (for the Firestore and Realtime Database emulators).

1. Start the local Auth (`9099`), Firestore (`8080`), RTDB (`9000`), and Emulator UI (`4000`) suite:

   ```powershell
   corepack pnpm emulators
   ```

   This compiles rules from `apps/firestore/*.tmpl*` into gitignored `apps/firestore/.generated/`. Emulator mode always uses the tracked example policy, independently of production credentials. Production uses `ALLOWLIST_EMAILS` / `ALLOWLIST_DOMAINS` or gitignored `apps/firestore/allowlist.local.json`; production builds reject example domains.

2. In a second terminal, start the client dev server:

   ```powershell
   corepack pnpm dev
   ```

   In dev mode (`vite`), the client automatically targets the local emulators using demo project `demo-t3-gather` (even if `.env.local` holds real project values). Set `VITE_FIREBASE_EMULATORS=false` in `apps/client/.env.local` to connect to a real Firebase project instead.

3. Run the automated multi-client emulator integration suite (starts and stops emulators automatically):

   ```powershell
   corepack pnpm test:emulator
   ```

## Build & Check

```powershell
corepack pnpm check
corepack pnpm lint
corepack pnpm test
corepack pnpm format:check
corepack pnpm test:e2e
corepack pnpm build
corepack pnpm start
```

The browser suite signs in eight independent Google-emulator accounts and checks office movement, projectile hits, group chat, private messages, and shared farm persistence. It starts and stops its own emulators; stop manually running emulators before invoking it.

## Cloud verification

After deployment, save each real Google account once in the opened Chrome window:

```powershell
corepack pnpm e2e:cloud:login personal
corepack pnpm e2e:cloud:login work
corepack pnpm test:e2e:cloud
```

Firebase login state, including IndexedDB, is saved under gitignored `.state/cloud/`. Each account uses a separate browser context. A missing session fails the cloud check with setup instructions; emulator success does not count as a cloud sign-in result.

The cloud suite checks lobby/reload behavior and Farm synchronization in two isolated browser contexts using the same real Google account. Farm acceptance needs one unlocked empty plot: it plants White Radish, verifies synchronization and reload persistence, then clears that test crop and verifies cleanup after another reload. Normal seed/coin consumption and planting XP remain; existing crops are left intact. Set `E2E_RELEASE_SHA` to require the public `/version.json` to match the expected full commit SHA.

To check a feature locally against real Firebase, start Vite with `VITE_FIREBASE_EMULATORS=false` and run the saved-session smoke with `E2E_CLOUD_URL=http://127.0.0.1:5173`. The test copies the saved browser state in memory to the local origin; saved credentials and the public deployment are unchanged.

## Deployment

The [Firebase guide](apps/firestore/README.md) documents exact-email and exact-domain admission, deployment variables, and GitHub Actions Workload Identity Federation. The workflow verifies every branch push and pull request. Only `main` deploys through the `production` environment after checks pass; feature branches run CI only.

For an authorized local deployment with the production policy and `apps/client/.env.local` configured:

```powershell
corepack pnpm rules:build
corepack pnpm build
corepack pnpm --filter @t3-gather/firestore exec firebase deploy --only firestore,database,hosting --project t3-gather-daddc576
```

New builds publish `/version.json`. Open Gather tabs offer a Reload button when the version changes; ongoing games are not reloaded automatically.
