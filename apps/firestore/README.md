# Firebase rules and deployment

Production rules use a verified Google account allowlist. Configure either or both policy lists in gitignored `allowlist.local.json`:

```json
{
  "emails": ["teammate@gmail.com"],
  "domains": ["company.dev"]
}
```

Email addresses and domains are trimmed and lowercased. Domains match the entire email domain: `company.dev` does not include subdomains or lookalikes. Do not put `*` or `@` in a domain entry. Both databases also require the Google sign-in provider and a verified email.

`ALLOWLIST_EMAILS` and `ALLOWLIST_DOMAINS` environment variables override the local policy for production. Each accepts addresses or domains separated by whitespace, commas, or semicolons. Configure both variables together when both lists are needed; environment policy replaces the local file rather than merging it.

```powershell
pnpm rules:build
pnpm test:emulator
```

The emulator build always uses tracked `allowlist.example.json`, independently of local files and environment policy. This keeps the test identities reproducible. Compiled rules under `.generated/` are gitignored. Firestore compiles exact emails into SHA-256 hashes; its explicit domain list is readable. RTDB requires plaintext email comparisons, so never commit generated rules.

The negative rules suite runs before client integration tests in `test:emulator`. It verifies account admission, private profiles and cursors, DM membership and atomic writes, room envelope revisions, and presence/projectile payload validation. Partitioned room parts (`gameRooms/{roomDocId}/parts/{partKey}`) require an existing board, a valid key, `revision + 1`, and at most 64 state fields. If the board sets `partWriters` to `owner-only`, only the owner can write a part, and the board cannot change that value. Farm uses lightweight structural rules (allowlist, `revision + 1`, `schemaVersion == 1`, 50-player cap, no deleting other players, and actor UID match) among trusted teammates; client reducers and Zod schemas own gameplay logic.

# GitHub Actions

`.github/workflows/deploy.yml` checks every branch push and pull request. Deployment runs only for a successful `main` push or a manual run on `main`, using the `production` environment and Google Workload Identity Federation. See the [CI/CD guide](../../docs/ci-cd.md) for the exact identity policy and setup script.

Configure these repository or environment variables:

| Variable                         | Value                                                                           |
| -------------------------------- | ------------------------------------------------------------------------------- |
| `FIREBASE_PROJECT_ID`            | Firebase project ID                                                             |
| `VITE_FIREBASE_AUTH_DOMAIN`      | The project's Firebase Auth domain                                              |
| `VITE_FIREBASE_DATABASE_URL`     | The project's HTTPS RTDB URL                                                    |
| `GCP_WORKLOAD_IDENTITY_PROVIDER` | Full WIF provider resource name                                                 |
| `FIREBASE_SERVICE_ACCOUNT`       | Service account email authorized to deploy Firebase rules, indexes, and Hosting |

Configure these secrets:

| Secret                  | Value                                     |
| ----------------------- | ----------------------------------------- |
| `VITE_FIREBASE_API_KEY` | Firebase web configuration API key        |
| `ALLOWLIST_EMAILS`      | Optional explicit Google email list       |
| `ALLOWLIST_DOMAINS`     | Optional exact Google account domain list |

At least one allowlist secret must contain entries. Configure the WIF trust to admit only this repository's `main` deployment, grant the service account only the Firebase deployment permissions it needs, and allow that identity to impersonate it. No service account key is stored in the workflow.

After deployment, `smoke:cloud` checks Hosting HTTP 200, security headers, and rejection of unauthenticated Firestore and RTDB access. It does not replace the saved-Google-session browser smoke test.
