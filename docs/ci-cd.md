# CI and Production Deployment

Every branch push and pull request runs the `verify` job in [deploy.yml](../.github/workflows/deploy.yml): static safety & layout checks (`check:safety`), TypeScript (`check`), ESLint and dependency boundaries (`lint`), formatting (`format:check`), workspace & script unit tests (`test`, `test:scripts`), Firebase security/integration tests (`test:emulator`), Playwright browser E2E (`test:e2e`), and a production build (`build`). Pull requests also produce a restricted-path audit summary for reviewers. Verification uses emulator fixtures only and never receives production secrets.

Only a successful run on `refs/heads/main` enters the `deploy` job under the GitHub `production` environment. Feature branches and pull requests run CI without changing the public deployment.

## Pull Request & Branch Protection Policy

All changes to `main` should arrive through a Pull Request rather than direct pushes:

- Require the `verify` status check to pass before merging.
- Require maintainer code-owner review (`.github/CODEOWNERS`), especially for protected paths (`.agents/`, `.githooks/`, `.github/`, `apps/firestore/`, `apps/t3-link/`, `apps/client/src/{kernel,engine,ui,main.tsx}`, `scripts/checks/`, package manifests, lint/boundary configs, `firebase.json`, `AGENTS.md`, and `CLAUDE.md`).
- Restrict direct pushes and force pushes to `main` via GitHub Branch Protection / Rulesets.

See [CONTRIBUTING.md](../CONTRIBUTING.md), [AGENTS.md](../AGENTS.md), and [Non-Technical Contributor Guide](non-tech-guide.md) for contributor tiers and mandatory pre-PR checks.

## Optional AI PR Semantic Review

[pr-ai-review.yml](../.github/workflows/pr-ai-review.yml) runs `scripts/checks/ai-pr-review.mjs` on non-draft same-repository Pull Requests after the free static safety gate passes. It reviews only high-signal semantic checks that static tools cannot cover (requirement-vs-implementation gaps, code boundary workarounds, legacy live-save compatibility, subtle Spark quota or edge-case traps, and ASD-STE100 documentation clarity) while skipping lockfiles and binary assets to preserve AI credits.

Configure optional repository secrets/variables to enable it (the workflow skips cleanly when `AI_REVIEW_API_KEY` is unset):

| Setting              | Type     | Default / Purpose                                                                        |
| -------------------- | -------- | ---------------------------------------------------------------------------------------- |
| `AI_REVIEW_API_KEY`  | Secret   | API key for any OpenAI-compatible chat completions endpoint                              |
| `AI_REVIEW_BASE_URL` | Variable | Default: `https://generativelanguage.googleapis.com/v1beta/openai`                       |
| `AI_REVIEW_MODEL`    | Variable | Default: `gemini-2.5-flash`                                                              |
| `AI_REVIEW_STRICT`   | Variable | Default: `false` (advisory comment); set `true` to fail CI on `HIGH` or `BLOCK` findings |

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

Production deploys embed `github.sha` in the Firebase release message. Post-deploy `smoke:cloud` fetches `/version.json` over HTTPS and requires `commit === github.sha`, along with Hosting HTTP 200, security headers, and unauthenticated DB rejection. Real Google-session browser checks (`corepack pnpm test:e2e:cloud`) remain a separate release acceptance check.
