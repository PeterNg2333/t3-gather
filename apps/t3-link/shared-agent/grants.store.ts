import { randomUUID, type webcrypto } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { isRecord } from '../json.helper.ts'
import { generateIdentity, generateToken } from './relay-crypto.helper.ts'

const UID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/
const MAX_LABEL_CHARS = 64

interface HostAuthConfig {
  readonly uid: string
  readonly email: string
  readonly displayName: string
  readonly refreshToken: string
  readonly apiKey: string
  readonly databaseUrl: string
  readonly authEmulatorOrigin?: string
  readonly updatedAt: number
}

interface CallerGrant {
  readonly id: string
  readonly uid: string
  readonly label: string
  readonly token: string
  readonly createdAt: number
  readonly revokedAt?: number
}

interface GrantsDocument {
  readonly version: 1
  readonly session: string
  readonly hostPub: string
  readonly hostPrivateJwk: webcrypto.JsonWebKey
  readonly auth?: HostAuthConfig
  readonly grants: readonly CallerGrant[]
}

const grantsFilePath = (stateDirectory: string): string => join(stateDirectory, 'grants.json')

const parseAuth = (raw: unknown): HostAuthConfig | undefined => {
  if (!isRecord(raw)) return undefined
  if (
    typeof raw.uid !== 'string' ||
    !UID_PATTERN.test(raw.uid) ||
    typeof raw.email !== 'string' ||
    typeof raw.displayName !== 'string' ||
    typeof raw.refreshToken !== 'string' ||
    !raw.refreshToken ||
    typeof raw.apiKey !== 'string' ||
    !raw.apiKey ||
    typeof raw.databaseUrl !== 'string' ||
    !raw.databaseUrl ||
    typeof raw.updatedAt !== 'number'
  ) {
    return undefined
  }
  const authEmulatorOrigin =
    typeof raw.authEmulatorOrigin === 'string' && raw.authEmulatorOrigin
      ? raw.authEmulatorOrigin
      : undefined
  return {
    uid: raw.uid,
    email: raw.email,
    displayName: raw.displayName,
    refreshToken: raw.refreshToken,
    apiKey: raw.apiKey,
    databaseUrl: raw.databaseUrl,
    ...(authEmulatorOrigin ? { authEmulatorOrigin } : {}),
    updatedAt: raw.updatedAt,
  }
}

const parseGrant = (raw: unknown): CallerGrant | null => {
  if (!isRecord(raw)) return null
  if (
    typeof raw.id !== 'string' ||
    typeof raw.uid !== 'string' ||
    !UID_PATTERN.test(raw.uid) ||
    typeof raw.label !== 'string' ||
    typeof raw.token !== 'string' ||
    !raw.token ||
    typeof raw.createdAt !== 'number'
  ) {
    return null
  }
  const revokedAt = typeof raw.revokedAt === 'number' ? raw.revokedAt : undefined
  return {
    id: raw.id,
    uid: raw.uid,
    label: raw.label,
    token: raw.token,
    createdAt: raw.createdAt,
    ...(revokedAt !== undefined ? { revokedAt } : {}),
  }
}

const parseGrantsDocument = (raw: unknown): GrantsDocument | null => {
  if (!isRecord(raw) || raw.version !== 1) return null
  if (
    typeof raw.session !== 'string' ||
    typeof raw.hostPub !== 'string' ||
    !isRecord(raw.hostPrivateJwk) ||
    !Array.isArray(raw.grants)
  ) {
    return null
  }
  const grants = raw.grants.map(parseGrant).filter((item): item is CallerGrant => item !== null)
  const auth = parseAuth(raw.auth)
  return {
    version: 1,
    session: raw.session,
    hostPub: raw.hostPub,
    hostPrivateJwk: raw.hostPrivateJwk as webcrypto.JsonWebKey,
    ...(auth ? { auth } : {}),
    grants,
  }
}

const readGrants = async (stateDirectory: string): Promise<GrantsDocument | null> => {
  try {
    const raw: unknown = JSON.parse(await readFile(grantsFilePath(stateDirectory), 'utf8'))
    return parseGrantsDocument(raw)
  } catch {
    return null
  }
}

const writeGrants = async (stateDirectory: string, doc: GrantsDocument): Promise<void> => {
  const filePath = grantsFilePath(stateDirectory)
  await mkdir(dirname(filePath), { recursive: true })
  await writeFile(filePath, `${JSON.stringify(doc, null, 2)}\n`, { mode: 0o600 })
}

const ensureGrants = async (stateDirectory: string): Promise<GrantsDocument> => {
  const existing = await readGrants(stateDirectory)
  if (existing) return existing
  const identity = await generateIdentity()
  const doc: GrantsDocument = {
    version: 1,
    session: randomUUID(),
    hostPub: identity.pub,
    hostPrivateJwk: identity.privateJwk,
    grants: [],
  }
  await writeGrants(stateDirectory, doc)
  return doc
}

const saveHostAuth = async (
  stateDirectory: string,
  auth: HostAuthConfig,
): Promise<GrantsDocument> => {
  const doc = await ensureGrants(stateDirectory)
  const updated: GrantsDocument = { ...doc, auth }
  await writeGrants(stateDirectory, updated)
  return updated
}

const addCallerGrant = async (
  stateDirectory: string,
  input: { uid: string; label?: string; now?: number },
): Promise<{ doc: GrantsDocument; grant: CallerGrant }> => {
  const uid = input.uid.trim()
  if (!UID_PATTERN.test(uid)) {
    throw new Error('Caller UID must contain 1 to 128 letters, digits, underscores, or hyphens.')
  }
  const label = (input.label?.trim() || uid).slice(0, MAX_LABEL_CHARS)
  const doc = await ensureGrants(stateDirectory)
  const grant: CallerGrant = {
    id: randomUUID().slice(0, 8),
    uid,
    label,
    token: generateToken(),
    createdAt: input.now ?? Date.now(),
  }
  const updated: GrantsDocument = { ...doc, grants: [...doc.grants, grant] }
  await writeGrants(stateDirectory, updated)
  return { doc: updated, grant }
}

const revokeCallerGrant = async (
  stateDirectory: string,
  idOrUid: string,
  now = Date.now(),
): Promise<{ doc: GrantsDocument; revoked: number }> => {
  const target = idOrUid.trim()
  const doc = await ensureGrants(stateDirectory)
  let revoked = 0
  const grants = doc.grants.map((grant) => {
    if (grant.revokedAt !== undefined) return grant
    if (grant.id !== target && grant.uid !== target) return grant
    revoked += 1
    return { ...grant, revokedAt: now }
  })
  const updated: GrantsDocument = { ...doc, grants }
  if (revoked > 0) await writeGrants(stateDirectory, updated)
  return { doc: updated, revoked }
}

const findActiveGrants = (doc: GrantsDocument, callerUid: string): readonly CallerGrant[] =>
  doc.grants.filter((grant) => grant.uid === callerUid && grant.revokedAt === undefined)

export {
  addCallerGrant,
  ensureGrants,
  findActiveGrants,
  grantsFilePath,
  readGrants,
  revokeCallerGrant,
  saveHostAuth,
  writeGrants,
}
export type { CallerGrant, GrantsDocument, HostAuthConfig }
