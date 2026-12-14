# Staging Branch Previews and Private Snapshots

This guide explains how maintainers configure private team snapshots and isolated staging branch previews without exposing production data in a public repository.

## 1. Public vs. Private Data Rules

- Keep `PeterNg2333/t3-gather` free of real user emails, UIDs, direct messages, and production secrets.
- Store the public zero-PII emulator fixture in `apps/firestore/seeds/prod-like.snapshot.json`.
- Store private team snapshots only in a separate private GitHub repository or encrypted local file.
- Pull private snapshots into gitignored `.state/private-snapshot.json`. Both `.gitignore` and `scripts/checks/safety-check.mjs` block `.state/` from commits.

## 2. Seeded Local Emulators

Run the public zero-PII snapshot on any branch:

```powershell
pnpm emulators:seeded
```

This seeds four allowlisted test accounts:

- `alice@example.com`: active teammate with Farm crops, Personal Base items, assets, and chat.
- `bob@example.com`: teammate and visitor for read-only and DM privacy checks.
- `legacy@team.example.com`: legacy v1 save missing optional fields.
- `maxed@team.example.com`: boundary account at 8/8 asset slots, 999 farm stock, 24 base items, and 20 logs.

## 3. Private Team Snapshots (Local Emulator Only)

### Maintainer Setup

1. Create a private GitHub repository (for example `PeterNg2333/t3-gather-private-data`).
2. Add only trusted team members as collaborators.
3. Optional: sanitize a local export before uploading to strip emails, UIDs, DM text, and external URLs:

   ```powershell
   pnpm snapshot:sanitize -- --input .state/raw-export.json --output .state/safe-snapshot.json
   ```

4. Optional: encrypt the snapshot with AES-256-GCM before storing it:

   ```powershell
   $env:GATHER_SNAPSHOT_KEY = "<shared-team-passphrase>"
   pnpm snapshot:encrypt -- --input .state/safe-snapshot.json --output .state/snapshot.json.enc
   ```

5. Upload `snapshot.json` (or `snapshot.json.enc`) to the private repository.

### Teammate Usage on Any Feature Branch

1. Authenticate with GitHub CLI (`gh auth login`).
2. Pull the private snapshot into `.state/private-snapshot.json`:

   ```powershell
   $env:GATHER_PRIVATE_SNAPSHOT_REPO = "PeterNg2333/t3-gather-private-data"
   pnpm snapshot:pull
   ```

   If the file is encrypted, also set `GATHER_SNAPSHOT_KEY` and `GATHER_PRIVATE_SNAPSHOT_PATH="snapshot.json.enc"`.

3. Start the local emulators with the private snapshot:

   ```powershell
   pnpm emulators:seeded -- --private
   ```

4. Only for an explicit local E2E request, stop your own emulators and run the private check.

   ```powershell
   pnpm verify:feature <feature-slug> --local-e2e --private
   ```

All writes happen inside the local `demo-t3-gather` emulator. Production Firebase data stays untouched.

## 4. Isolated `dev` Firebase Environment and Staging Previews

The `deploy_dev` and `preview` jobs in `.github/workflows/deploy.yml` use a separate Firebase project configured under the GitHub `staging` environment:

- **Dev baseline (`deploy_dev` job):** After production deployment and cloud smoke pass, the same main revision updates staging rules and Hosting.
- **PR preview (`preview` label):** A same-repo main PR can deploy a 7-day Hosting preview channel (`pr-<number>`) in staging.

Create feature branches from `main`. Open each feature PR against `main`, including changes that need dev testing.
Keep the PR in Draft while testing its preview. Test the latest version after each push, then mark the PR ready.
The same PR tracks the change through release. GitHub prevents Draft PRs from merging.

Each app PR runs fast checks, emulator integration, and full browser tests. Main CI reuses only matching successful evidence.
Changed inputs, missing evidence, or a changed toolchain trigger tests again. Production deployment always runs its own cloud smoke.
The dev baseline uses the released source revision with staging configuration. Staging and production build outputs can differ.

### Security Boundaries

- External fork Pull Requests never trigger `preview` and never receive staging secrets.
- The `dev` Firebase project uses the same Google Auth and team allowlist rules (`ALLOWLIST_EMAILS` / `ALLOWLIST_DOMAINS`) as production. Unauthenticated visitors get 0 database reads.
- Dev uses a separate Firebase project and RTDB URL. The baseline update rejects production targets.
- Preview channels share staging Auth, Firestore, RTDB, and rules. They do not have separate databases.
- A preview updates Hosting only. Use local emulator tests for changes that require new rules before release.
- Production saves never synchronize into staging. A baseline deployment does not copy or reset player data.
- Main PRs retain existing review, code-owner, and required-check protections.

### Existing Dev Branch Work

Keep the legacy `dev` branch until its unpublished changes reach main through a verified PR.
Do not reset, force-push, or delete it during migration. Do not add new features there.
If main changes first, update the existing release PR and verify the combined changes again.
New main PRs and staging previews do not require a Git branch named `dev`.

### One-Time Maintainer Setup

1. Create a second free Firebase Spark project (for example `t3-gather-dev`).
2. Enable Google Sign-In, Firestore, Realtime Database, and Firebase Hosting on `t3-gather-dev`.
3. Create a GitHub Environment named `staging` in repository Settings -> Environments.
4. Configure these Environment variables (`vars`) in `staging`:
   - `FIREBASE_PROJECT_ID`
   - `VITE_FIREBASE_AUTH_DOMAIN`
   - `VITE_FIREBASE_DATABASE_URL`
   - `VITE_FIREBASE_STORAGE_BUCKET`
   - `VITE_FIREBASE_APP_ID`
   - `GCP_WORKLOAD_IDENTITY_PROVIDER`
   - `FIREBASE_SERVICE_ACCOUNT`
5. Configure these Environment secrets (`secrets`) in `staging`:
   - `ALLOWLIST_EMAILS`
   - `ALLOWLIST_DOMAINS`
   - `VITE_FIREBASE_API_KEY`
   - `VITE_FIREBASE_MESSAGING_SENDER_ID`
6. For `preview` label builds (isolated `preview_build` job with zero deployment credentials), add matching public client repository variables: `STAGING_FIREBASE_PROJECT_ID`, `STAGING_FIREBASE_API_KEY`, `STAGING_FIREBASE_AUTH_DOMAIN`, `STAGING_FIREBASE_DATABASE_URL`, `STAGING_FIREBASE_STORAGE_BUCKET`, `STAGING_FIREBASE_MESSAGING_SENDER_ID`, and `STAGING_FIREBASE_APP_ID`.
7. Optional: set repository variable `MAINTAINER_LOGINS` (comma-separated GitHub logins, defaults to `PeterNg2333`) to control who can edit Tier 3 paths without the `allow-tier3` label.
8. Complete a main release to initialize the dev baseline. Add `preview` to a same-repo Draft PR for a preview URL.

### Missing Configuration and Recovery

If staging configuration is absent, production can still release. The baseline job reports `NOT CONFIGURED` and a warning.
This warning does not mean dev was updated. Configure staging, then rerun the baseline job from the latest successful main release.
If baseline deployment or smoke fails, production remains released. Fix staging, then rerun that baseline job.
Before a retry, confirm its main revision is still the latest successful production release. Never restore an older baseline accidentally.
