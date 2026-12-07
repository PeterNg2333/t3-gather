# CI and production deployment

Every branch push and pull request runs the verification job in [deploy.yml](../.github/workflows/deploy.yml): TypeScript, ESLint and import boundaries, formatting, unit tests, Firebase security/integration tests, browser E2E, and a production build. Verification uses emulator fixtures and does not receive production secrets.

Only a successful run on `refs/heads/main` can enter the `production` deployment job. Manual runs must also target `main`. The GitHub `production` environment accepts only the `main` branch. Feature pushes, including `feat/milestone-2b-mvp`, run CI without changing the public deployment.

## Keyless identity

The deployment identity is scoped to the existing Firebase project `t3-gather-daddc576` (project number `542435175340`):

| Resource               | Identifier                                                           |
| ---------------------- | -------------------------------------------------------------------- |
| Service account        | `github-t3-gather-deploy@t3-gather-daddc576.iam.gserviceaccount.com` |
| Workload identity pool | `github-t3-gather-prod`                                              |
| OIDC provider          | `github-production`                                                  |
| Repository ID          | `1475707024`                                                         |
| Repository owner ID    | `95013548`                                                           |

The provider accepts GitHub's issuer only when the immutable repository and owner IDs match, the ref is `refs/heads/main`, the environment and subject identify `production`, the workflow is this repository's `.github/workflows/deploy.yml` on `main`, and the event is a push or manual dispatch. A repository-scoped principal receives `roles/iam.workloadIdentityUser` on this service account only. No service account key or project-wide token-creator role is used.

This repository uses GitHub's default immutable subject: `repo:PeterNg2333@95013548/t3-gather@1475707024:environment:production`. The setup script reads and validates the repository's OIDC subject configuration before applying the provider condition. The older name-only subject is rejected.

The identity setup follows [Google's deployment-pipeline federation guide](https://cloud.google.com/iam/docs/workload-identity-federation-with-deployment-pipelines) and [GitHub's OIDC token claims](https://docs.github.com/en/actions/reference/security/oidc).

The service account receives these product-scoped roles:

- `roles/firebasehosting.admin` for Hosting releases. Firebase Hosting requires a predefined role.
- `roles/firebaserules.admin` for Firestore rules compilation and releases.
- `roles/datastore.indexAdmin` for Firestore index deployment, without document access.
- `roles/serviceusage.apiKeysViewer`, required by Firebase CLI deployment.
- Custom `firebaseCliDeployment`, defined in [ci-deployment.role.json](../apps/firestore/scripts/ci-deployment.role.json), for existing RTDB instance metadata/rules updates and API checks. It cannot create or delete RTDB instances or enable APIs.

RTDB uses `firebasedatabase.instances.update` for rules deployment; Google also grants data-write capability through that permission. The workflow identity is therefore restricted to the trusted production workflow rather than shared with feature CI. The service account has no Owner, Editor, Firebase Admin, or Firestore document-writer role. See [Firebase IAM permissions](https://firebase.google.com/docs/projects/iam/permissions) and [Firebase product roles](https://firebase.google.com/docs/projects/iam/roles-predefined-product).

## Configuration

Production environment variables and secrets are listed in the [Firebase configuration guide](../apps/firestore/README.md). They are sourced from the gitignored local web configuration and allowlist. Exact account emails and the web API key are encrypted GitHub environment secrets; their values are not logged by the setup script.

[configure-ci.ps1](../apps/firestore/scripts/configure-ci.ps1) configures the APIs, dedicated service account and roles, restricted identity provider, production environment branch policy, variables, and secrets. It is safe to rerun against this repository and project. Run it from the repository root while signed into GitHub and the Google project owner's account:

```powershell
.\apps\firestore\scripts\configure-ci.ps1 -CloudAccount 'project-owner@example.net'
```

If `gcloud` selects a Windows App Execution Alias instead of Python, set `CLOUDSDK_PYTHON` to an installed Python interpreter before running the script. The script passes the selected Google account explicitly and does not change the active gcloud configuration.

The setup changes deployment identity and configuration only. It does not invoke Firebase deployment, alter application data, merge branches, or change branch protection. A complete production token exchange and deployment are verified on the next authorized `main` release; feature CI cannot authenticate as production.

## Verify a pushed commit

Use the exact pushed commit to find its Actions run:

```powershell
gh run list --repo PeterNg2333/t3-gather --branch feat/milestone-2b-mvp --commit '<full-commit-sha>' --json databaseId,headSha,status,conclusion,url
gh run view '<run-id>' --repo PeterNg2333/t3-gather --json headSha,status,conclusion,jobs,url
```

Production deploys include the full GitHub commit in their Firebase release message. The post-deploy smoke test fetches `/version.json` over HTTPS and requires its full `commit` value to equal `github.sha`; it also checks Hosting, security headers, and unauthenticated database rejection. This prevents a successful deploy command from being mistaken for verification of the expected public build. Real Google-session browser checks remain a separate acceptance check.
