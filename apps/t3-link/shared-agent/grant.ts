import { APP_ORIGINS } from '../constants.ts'
import { readAuditLog } from './audit.store.ts'
import { openBrowserUrl, waitForBrowserAuth } from './auth-handoff.helper.ts'
import {
  addCallerGrant,
  ensureGrants,
  readGrants,
  revokeCallerGrant,
  saveHostAuth,
} from './grants.store.ts'
import { defaultStateDirectory } from './isolation.helper.ts'
import { buildBrowserInviteUrl, buildRelayUrl } from './relay-crypto.helper.ts'

const DEFAULT_GATHER_ORIGIN = APP_ORIGINS[0] ?? 'https://t3-gather-daddc576.web.app'

const readFlag = (args: readonly string[], name: string): string | undefined => {
  const index = args.indexOf(name)
  return index >= 0 ? args[index + 1] : undefined
}

const maskToken = (token: string): string => `${token.slice(0, 10)}...${token.slice(-4)}`

const runLogin = async (stateDir: string, origin: string): Promise<void> => {
  const payload = await waitForBrowserAuth({
    gatherOrigin: origin,
    role: 'host',
    onReady: (authUrl) => {
      console.log(`Open Gather in your browser and approve host relay sign-in:\n${authUrl}`)
      openBrowserUrl(authUrl)
    },
  })
  const doc = await saveHostAuth(stateDir, {
    ...payload,
    updatedAt: Date.now(),
  })
  const relayUrl = buildRelayUrl(origin, {
    owner: payload.uid,
    session: doc.session,
    pub: doc.hostPub,
  })
  console.log(
    JSON.stringify(
      {
        status: 'host-authenticated',
        uid: payload.uid,
        email: payload.email,
        relayUrl,
        activeGrants: doc.grants.filter((grant) => grant.revokedAt === undefined).length,
      },
      null,
      2,
    ),
  )
}

const runAdd = async (stateDir: string, args: readonly string[], origin: string): Promise<void> => {
  const uid = readFlag(args, '--uid')
  if (!uid) {
    throw new Error('Usage: grant:shared-agent -- add --uid <teammate-uid> [--label <name>]')
  }
  const label = readFlag(args, '--label')
  const { doc, grant } = await addCallerGrant(stateDir, { uid, label })
  const owner = doc.auth?.uid ?? '<run-grant-login-first>'
  const relayUrl = buildRelayUrl(origin, {
    owner,
    session: doc.session,
    pub: doc.hostPub,
  })
  const browserUrl = buildBrowserInviteUrl(origin, {
    owner,
    session: doc.session,
    secret: grant.token,
    pub: doc.hostPub,
  })
  console.log(
    JSON.stringify(
      {
        grantId: grant.id,
        uid: grant.uid,
        label: grant.label,
        relayUrl,
        token: grant.token,
        teammateLoginCommand: `node bridge.ts login --url "${relayUrl}" --token "${grant.token}"`,
        browserUrl,
        hostAuthenticated: Boolean(doc.auth),
      },
      null,
      2,
    ),
  )
}

const runList = async (stateDir: string): Promise<void> => {
  const doc = await readGrants(stateDir)
  if (!doc) {
    console.log(JSON.stringify({ hostAuthenticated: false, grants: [] }, null, 2))
    return
  }
  console.log(
    JSON.stringify(
      {
        hostAuthenticated: Boolean(doc.auth),
        ownerUid: doc.auth?.uid ?? null,
        ownerEmail: doc.auth?.email ?? null,
        session: doc.session,
        grants: doc.grants.map((grant) => ({
          id: grant.id,
          uid: grant.uid,
          label: grant.label,
          tokenPreview: maskToken(grant.token),
          active: grant.revokedAt === undefined,
          createdAt: new Date(grant.createdAt).toISOString(),
          ...(grant.revokedAt !== undefined
            ? { revokedAt: new Date(grant.revokedAt).toISOString() }
            : {}),
        })),
      },
      null,
      2,
    ),
  )
}

const runRevoke = async (stateDir: string, target: string | undefined): Promise<void> => {
  if (!target) {
    throw new Error('Usage: grant:shared-agent -- revoke <grant-id-or-uid>')
  }
  const { revoked } = await revokeCallerGrant(stateDir, target)
  console.log(JSON.stringify({ target, revoked }, null, 2))
}

const runLog = async (stateDir: string, args: readonly string[]): Promise<void> => {
  const limitFlag = readFlag(args, '--limit')
  const limit = limitFlag ? Number(limitFlag) : undefined
  if (limit !== undefined && (!Number.isFinite(limit) || limit < 1)) {
    throw new Error('Provide a positive number for --limit.')
  }
  const caller = readFlag(args, '--caller')
  const report = await readAuditLog(stateDir, {
    ...(limit !== undefined ? { limit } : {}),
    ...(caller ? { caller } : {}),
  })
  console.log(JSON.stringify(report, null, 2))
}

const main = async (): Promise<void> => {
  const args = process.argv.slice(2)
  const command = args[0] ?? 'list'
  const origin = readFlag(args, '--origin') ?? DEFAULT_GATHER_ORIGIN
  const stateDir = defaultStateDirectory()
  if (command === 'login') {
    await runLogin(stateDir, origin)
    return
  }
  if (command === 'add') {
    await runAdd(stateDir, args.slice(1), origin)
    return
  }
  if (command === 'list') {
    await ensureGrants(stateDir)
    await runList(stateDir)
    return
  }
  if (command === 'revoke') {
    await runRevoke(stateDir, args[1])
    return
  }
  if (command === 'log') {
    await runLog(stateDir, args.slice(1))
    return
  }
  throw new Error(
    'Commands: login | add --uid <uid> [--label <name>] | list | log [--limit <n>] [--caller <uid-or-label>] | revoke <id-or-uid>',
  )
}

await main()
