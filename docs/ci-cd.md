# CI and Production Deployment

The workflow in [deploy.yml](../.github/workflows/deploy.yml) runs on pull requests, pushes to `main`, and manual runs. Every run starts with the `plan` job. This job runs static safety checks (`scripts/checks/safety-check.mjs`), audits PR scope, and classifies changed files as `docs-only`, `t3-link-only`, or `app`.

Based on the change scope, labels, and branch, the workflow runs these jobs in parallel:

- `checks`: runs script tests (`test:scripts`), TypeScript (`check`), ESLint and dependency boundaries (`lint`), formatting (`format:check`), unit tests (`test`), and production build (`build`). It runs automatically on code changes and on `run-verify` or `run-full` PR labels.
- `emulator`: runs Firebase security and integration tests (`test:emulator`). It runs on app PRs and app merges to `main`. The `run-emulator` and `run-full` labels also request it.
- `feature_e2e` runs seeded browser tests for affected features on PRs. Review the `feature-verification-screenshots` artifact from the evidence source.
- `e2e` runs Playwright across eight parallel shards on app PRs and app merges to `main`. Each shard uses separate emulators. The `run-e2e` and `run-full` labels also request it.
  - Browser jobs use Ubuntu 24.04. This fixed OS version prevents changes to `ubuntu-latest` from breaking browser dependency installation.
  - The `@flakiness/playwright` reporter uses durations from `apps/client/e2e/timings.json`. By default, each spec file stays on one shard and keeps its test order. The independent Farm localization tests use parallel mode and can move between shards. Other tests can depend on earlier tests in their file and must stay together. A test without a timing record counts as one second. Upload of reports to Flakiness.io is disabled.
  - Each shard uploads `test-results` and its duration report as the `e2e-results-shard-N` artifact, also when tests fail.
  - To update the durations, download the `e2e-results-shard-*` artifacts from a successful CI run. Then run `pnpm --filter @t3-gather/client exec flakiness-playwright-timings build <report.json files> -o e2e/timings.json`. Use Linux CI reports. Windows reports use backslashes in file paths, which do not match Linux paths.
- `verify`: aggregates `plan`, `checks`, `feature_e2e`, `emulator`, and all `e2e` shards into one required status check. Docs-only PRs skip heavy jobs and still report a green `verify` check.

Jobs cache three layers to reduce startup time: the `pnpm` store, Firebase emulator binaries (`~/.cache/firebase/emulators`), and Playwright Chromium (`~/.cache/ms-playwright`). Verification uses emulator fixtures only and never receives production secrets.

The cache does not keep the OS packages for Playwright, so every `feature_e2e` and `e2e` job installs them with `apt`. Before the install, the `Prepare Ubuntu apt sources` step removes the `packages.microsoft.com` source that GitHub adds to the runner. The tests do not use this source, and an error from it stops `apt-get update`. The step then confirms that `apt-get update` loaded the Ubuntu `universe` archive. If a runner has no Ubuntu apt sources, the step stops the job with a clear error. Re-run the failed job to get a new runner.

Only a successful app run on `refs/heads/main` enters the `deploy` job under the GitHub `production` environment. Docs-only and `t3-link`-only merges skip production deployment. Feature branches and pull requests never change the public deployment.

## Pull Request & Branch Protection Policy

All changes to `main` should arrive through a Pull Request rather than direct pushes:

- Require the `verify` status check to pass before merging.
- Require maintainer code-owner review (`.github/CODEOWNERS`), especially for protected paths (`.agents/`, `.githooks/`, `.github/`, `apps/firestore/`, `apps/t3-link/`, `apps/client/src/{kernel,engine,ui,main.tsx}`, `scripts/checks/`, package manifests, lint/boundary configs, `firebase.json`, `AGENTS.md`, and `CLAUDE.md`).
- Restrict direct pushes and force pushes to `main` via GitHub Branch Protection / Rulesets.

See [CONTRIBUTING.md](../CONTRIBUTING.md), [AGENTS.md](../AGENTS.md), and [Non-Technical Contributor Guide](non-tech-guide.md) for contributor tiers and mandatory pre-PR checks.

## GitHub Copilot Code Review

Enable native **GitHub Copilot Code Review** in repository **Settings → Copilot → Code review** (or inside the `main` Ruleset with automatic review enabled for non-draft Pull Requests).

Copilot automatically loads [.github/copilot-instructions.md](../.github/copilot-instructions.md) to review semantic issues that static CI cannot catch: code boundary workarounds, original requirement vs. implementation gaps, TypeScript-first strict typing, legacy live-save compatibility, Spark free-tier quota traps, edge cases, and ASD-STE100 documentation hygiene.

## Keyless Identity

The deployment identity is scoped to Firebase project `t3-gather-daddc576` (project number `542435175340`):

| Resource               | Identifier                                                           |
| ---------------------- | -------------------------------------------------------------------- |
| Service account        | `github-t3-gather-deploy@t3-gather-daddc576.iam.gserviceaccount.com` |
| Workload identity pool | `github-t3-gather-prod`                                              |
| OIDC provider          | `github-production`                                                  |
| Repository ID          | `1475707024`                                                         |
| Repository owner ID    | `95013548`                                                           |

The provider accepts GitHub's issuer only when the immutable repository and owner IDs match, the ref is `refs/heads/main`, the environment and subject identify `production`, the workflow is `.github/workflows/deploy.yml` on `main`, and the event is a push or manual dispatch. This repository uses GitHub's immutable subject (`repo:PeterNg2333@95013548/t3-gather@1475707024:environment:production`); no service account key is stored in GitHub.

The service account holds product-scoped roles only:

- `roles/firebasehosting.admin` for Hosting releases.
- `roles/firebaserules.admin` for Firestore rules compilation and releases.
- `roles/datastore.indexAdmin` for Firestore index deployment (no document access).
- `roles/serviceusage.apiKeysViewer`, required by Firebase CLI deployment.
- Custom `firebaseCliDeployment` ([ci-deployment.role.json](../apps/firestore/scripts/ci-deployment.role.json)) for existing RTDB rules updates and API checks. Because `firebasedatabase.instances.update` also carries RTDB data-write capability, this identity is strictly locked to the trusted `main` production workflow.

## Configuration

Production variables and secrets are documented in [apps/firestore/README.md](../apps/firestore/README.md). To configure or re-apply APIs, service account roles, WIF provider, environment policy, variables, and secrets from the repository root while signed into GitHub and the Google project owner account:

```powershell
.\apps\firestore\scripts\configure-ci.ps1 -CloudAccount 'project-owner@example.net'
```

If `gcloud` selects a Windows App Execution Alias instead of Python, set `CLOUDSDK_PYTHON` to an installed Python interpreter before running the script.

## Verify a Pushed Commit

```powershell
gh run list --repo PeterNg2333/t3-gather --branch <branch-name> --commit '<full-commit-sha>' --json databaseId,headSha,status,conclusion,url
gh run view '<run-id>' --repo PeterNg2333/t3-gather --json headSha,status,conclusion,jobs,url
```

Production deploys embed `github.sha` in the Firebase release message. Post-deploy `smoke:cloud` fetches `/version.json` over HTTPS and requires `commit === github.sha`, along with Hosting HTTP 200, security headers, and unauthenticated DB rejection. Real Google-session browser checks (`pnpm test:e2e:cloud`) remain a separate release acceptance check.
