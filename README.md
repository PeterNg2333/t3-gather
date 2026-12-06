# T3 Gather

Minimal React 19 + TypeScript + Vite + Firebase workspace for the production build.

- Frontend app: [`apps/client/`](apps/client/)
- Firebase / Firestore rules & indexes: [`apps/firestore/`](apps/firestore/)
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

   This compiles baseline rules from `apps/firestore/*.tmpl*` into gitignored `apps/firestore/.generated/`. Allowlist sources are resolved in order: `ALLOWLIST_EMAILS` env → gitignored `apps/firestore/allowlist.local.json` → `apps/firestore/allowlist.example.json` (emulator mode only; production `corepack pnpm rules:build` refuses `example.com`).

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
