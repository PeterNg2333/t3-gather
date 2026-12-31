import { randomUUID, type webcrypto } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import {
  APPROVAL_WAIT_TIMEOUT_MS,
  DEFAULT_MODEL,
  DEFAULT_RPD,
  DEFAULT_RPM,
  MAX_AUDIT_ENTRIES,
  MAX_RPD,
  MAX_RPM,
  MODEL_PATTERN,
  UID_PATTERN,
} from './constants.ts'
import { generateIdentity, generateToken } from './crypto.helper.ts'
import { isRecord } from './json.helper.ts'
import type {
  AgentMode,
  AgentReply,
  AuditEntry,
  AuditReport,
  AuditSummary,
  CallerGrant,
  GrantsDocument,
  HostAuthConfig,
  HostConfig,
} from './types.ts'

const MAX_LABEL_CHARS = 64
const MAX_PREVIEW_CHARS = 120
const MAX_ERROR_CHARS = 240
const VALID_AUDIT_STATUSES = new Set(['ok', 'busy', 'error', 'rejected'])

interface ConversationRow {
  readonly id: string
  readonly context_hash: string
  readonly thread_id: string | null
  readonly turns: number
  readonly owner: string | null
  readonly owner_pid: number | null
}

interface RequestRow {
  readonly conversation: string
  readonly id: string
  readonly question_hash: string
  readonly status: string
  readonly result: string | null
}

interface ConversationStore {
  get(id: string): ConversationRow | undefined
  request(id: string, requestId: string): RequestRow | undefined
  acquire(id: string, contextHash: string): ConversationRow
  release(id: string): void
  reserve(id: string, requestId: string, questionHash: string): void
  pending(id: string): readonly RequestRow[]
  setThread(id: string, threadId: string): void
  complete(id: string, requestId: string, result: AgentReply): void
  close(): void
}

const isProcessAlive = (pid: number | null): boolean => {
  if (pid === null) return false
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return (error as NodeJS.ErrnoException).code !== 'ESRCH'
  }
}

const openConversationStore = (filePath: string): ConversationStore => {
  mkdirSync(dirname(filePath), { recursive: true })
  const db = new DatabaseSync(filePath)
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS conversations (
      id TEXT PRIMARY KEY, context_hash TEXT NOT NULL, thread_id TEXT,
      turns INTEGER NOT NULL DEFAULT 0, owner TEXT, owner_pid INTEGER);
    CREATE TABLE IF NOT EXISTS requests (
      conversation TEXT NOT NULL REFERENCES conversations(id), id TEXT NOT NULL,
      question_hash TEXT NOT NULL, status TEXT NOT NULL, result TEXT,
      PRIMARY KEY(conversation, id));`)
  const owner = randomUUID()
  const get = (id: string): ConversationRow | undefined =>
    db.prepare('SELECT * FROM conversations WHERE id=?').get(id) as ConversationRow | undefined
  const request = (id: string, requestId: string): RequestRow | undefined =>
    db.prepare('SELECT * FROM requests WHERE conversation=? AND id=?').get(id, requestId) as
      RequestRow | undefined

  const atomic = <T>(fn: () => T): T => {
    db.exec('BEGIN IMMEDIATE')
    try {
      const value = fn()
      db.exec('COMMIT')
      return value
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }

  return {
    get,
    request,
    acquire(id, contextHash) {
      return atomic(() => {
        db.prepare('INSERT OR IGNORE INTO conversations(id,context_hash) VALUES(?,?)').run(
          id,
          contextHash,
        )
        const row = get(id)
        if (!row) throw new Error('Failed to initialize conversation state.')
        if (row.context_hash !== contextHash) {
          throw new Error('The shared folder changed. Start a new conversation.')
        }
        if (row.owner && row.owner !== owner && isProcessAlive(row.owner_pid)) {
          throw new Error('This conversation is busy in another receiver. Retry later.')
        }
        db.prepare('UPDATE conversations SET owner=?,owner_pid=? WHERE id=?').run(
          owner,
          process.pid,
          id,
        )
        const updated = get(id)
        if (!updated) throw new Error('Failed to lock conversation state.')
        return updated
      })
    },
    release(id) {
      db.prepare('UPDATE conversations SET owner=NULL,owner_pid=NULL WHERE id=? AND owner=?').run(
        id,
        owner,
      )
    },
    reserve(id, requestId, questionHash) {
      db.prepare(
        "INSERT INTO requests(conversation,id,question_hash,status) VALUES(?,?,?,'dispatching')",
      ).run(id, requestId, questionHash)
    },
    pending(id) {
      return db
        .prepare("SELECT * FROM requests WHERE conversation=? AND status='dispatching'")
        .all(id) as unknown as readonly RequestRow[]
    },
    setThread(id, threadId) {
      db.prepare('UPDATE conversations SET thread_id=? WHERE id=?').run(threadId, id)
    },
    complete(id, requestId, result) {
      atomic(() => {
        const change = db
          .prepare(
            "UPDATE requests SET status='completed',result=? WHERE conversation=? AND id=? AND status='dispatching'",
          )
          .run(JSON.stringify(result), id, requestId)
        if (change.changes) {
          db.prepare('UPDATE conversations SET turns=turns+1 WHERE id=?').run(id)
        }
      })
    },
    close() {
      db.close()
    },
  }
}

const hostConfigPath = (stateDirectory: string): string => join(stateDirectory, 'host-config.json')
const grantsFilePath = (stateDirectory: string): string => join(stateDirectory, 'grants.json')
const auditLogPath = (stateDirectory: string): string => join(stateDirectory, 'audit.jsonl')

const readHostConfig = async (stateDirectory: string): Promise<HostConfig | null> => {
  try {
    const raw: unknown = JSON.parse(await readFile(hostConfigPath(stateDirectory), 'utf8'))
    if (
      !isRecord(raw) ||
      raw.version !== 1 ||
      typeof raw.folder !== 'string' ||
      !raw.folder.trim() ||
      (raw.mode !== 'read-only' && raw.mode !== 'supervised') ||
      typeof raw.model !== 'string' ||
      !MODEL_PATTERN.test(raw.model)
    ) {
      return null
    }
    const rpm =
      typeof raw.maxRequestsPerMinute === 'number' &&
      Number.isInteger(raw.maxRequestsPerMinute) &&
      raw.maxRequestsPerMinute >= 1 &&
      raw.maxRequestsPerMinute <= MAX_RPM
        ? raw.maxRequestsPerMinute
        : DEFAULT_RPM
    const rpd =
      typeof raw.maxRequestsPerDay === 'number' &&
      Number.isInteger(raw.maxRequestsPerDay) &&
      raw.maxRequestsPerDay >= 1 &&
      raw.maxRequestsPerDay <= MAX_RPD
        ? raw.maxRequestsPerDay
        : DEFAULT_RPD
    const approvalTimeoutMs =
      typeof raw.approvalTimeoutMs === 'number' &&
      Number.isInteger(raw.approvalTimeoutMs) &&
      raw.approvalTimeoutMs >= 15_000 &&
      raw.approvalTimeoutMs <= 900_000
        ? raw.approvalTimeoutMs
        : APPROVAL_WAIT_TIMEOUT_MS
    return {
      version: 1,
      folder: raw.folder,
      mode: raw.mode,
      model: raw.model || DEFAULT_MODEL,
      maxRequestsPerMinute: rpm,
      maxRequestsPerDay: rpd,
      approvalTimeoutMs,
    }
  } catch {
    return null
  }
}

const writeHostConfig = async (stateDirectory: string, config: HostConfig): Promise<void> => {
  const filePath = hostConfigPath(stateDirectory)
  await mkdir(dirname(filePath), { recursive: true })
  await writeFile(filePath, `${JSON.stringify(config, null, 2)}\n`, { mode: 0o600 })
}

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
  const mode: AgentMode = raw.mode === 'supervised' ? 'supervised' : 'read-only'
  const revokedAt = typeof raw.revokedAt === 'number' ? raw.revokedAt : undefined
  return {
    id: raw.id,
    uid: raw.uid,
    label: raw.label,
    mode,
    token: raw.token,
    createdAt: raw.createdAt,
    ...(revokedAt !== undefined ? { revokedAt } : {}),
  }
}

const readGrants = async (stateDirectory: string): Promise<GrantsDocument | null> => {
  try {
    const raw: unknown = JSON.parse(await readFile(grantsFilePath(stateDirectory), 'utf8'))
    if (
      !isRecord(raw) ||
      raw.version !== 1 ||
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
  input: { uid: string; label?: string; mode?: AgentMode; now?: number },
): Promise<{ doc: GrantsDocument; grant: CallerGrant }> => {
  const uid = input.uid.trim()
  if (!UID_PATTERN.test(uid)) {
    throw new Error('Caller UID must contain 1 to 128 letters, digits, underscores, or hyphens.')
  }
  const label = (input.label?.trim() || uid).slice(0, MAX_LABEL_CHARS)
  const mode: AgentMode = input.mode === 'supervised' ? 'supervised' : 'read-only'
  const doc = await ensureGrants(stateDirectory)
  const grant: CallerGrant = {
    id: randomUUID().slice(0, 8),
    uid,
    label,
    mode,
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

const clipText = (value: string, maxChars: number): string => {
  const singleLine = value.replace(/\s+/g, ' ').trim()
  return singleLine.length > maxChars ? `${singleLine.slice(0, maxChars - 3)}...` : singleLine
}

const parseAuditEntry = (line: string): AuditEntry | null => {
  if (!line.trim()) return null
  try {
    const raw: unknown = JSON.parse(line)
    if (
      !isRecord(raw) ||
      typeof raw.at !== 'number' ||
      typeof raw.callerUid !== 'string' ||
      typeof raw.label !== 'string' ||
      typeof raw.requestId !== 'string' ||
      typeof raw.questionPreview !== 'string' ||
      typeof raw.status !== 'string' ||
      !VALID_AUDIT_STATUSES.has(raw.status) ||
      typeof raw.durationMs !== 'number'
    ) {
      return null
    }
    const mode: AgentMode = raw.mode === 'supervised' ? 'supervised' : 'read-only'
    const grantId = typeof raw.grantId === 'string' ? raw.grantId : null
    const conversationId = typeof raw.conversationId === 'string' ? raw.conversationId : null
    const error = typeof raw.error === 'string' ? raw.error : undefined
    return {
      at: raw.at,
      callerUid: raw.callerUid,
      grantId,
      label: raw.label,
      mode,
      conversationId,
      requestId: raw.requestId,
      questionPreview: raw.questionPreview,
      status: raw.status as AuditEntry['status'],
      durationMs: raw.durationMs,
      ...(error ? { error } : {}),
    }
  } catch {
    return null
  }
}

const readAllAuditEntries = async (stateDirectory: string): Promise<AuditEntry[]> => {
  try {
    const raw = await readFile(auditLogPath(stateDirectory), 'utf8')
    return raw
      .split(/\r?\n/)
      .map(parseAuditEntry)
      .filter((entry): entry is AuditEntry => entry !== null)
  } catch {
    return []
  }
}

const appendAuditEntry = async (stateDirectory: string, entry: AuditEntry): Promise<void> => {
  const sanitized: AuditEntry = {
    at: entry.at,
    callerUid: entry.callerUid,
    grantId: entry.grantId,
    label: clipText(entry.label, 64),
    mode: entry.mode,
    conversationId: entry.conversationId,
    requestId: entry.requestId,
    questionPreview: clipText(entry.questionPreview, MAX_PREVIEW_CHARS),
    status: entry.status,
    durationMs: Math.max(0, Math.round(entry.durationMs)),
    ...(entry.error ? { error: clipText(entry.error, MAX_ERROR_CHARS) } : {}),
  }
  const existing = await readAllAuditEntries(stateDirectory)
  const bounded = [...existing, sanitized].slice(-MAX_AUDIT_ENTRIES)
  const filePath = auditLogPath(stateDirectory)
  await mkdir(dirname(filePath), { recursive: true })
  await writeFile(filePath, `${bounded.map((item) => JSON.stringify(item)).join('\n')}\n`, {
    mode: 0o600,
  })
}

const summarizeCallers = (entries: readonly AuditEntry[]): readonly AuditSummary[] => {
  const map = new Map<
    string,
    {
      callerUid: string
      label: string
      total: number
      ok: number
      rejected: number
      error: number
      busy: number
      lastAt: number
    }
  >()
  for (const entry of entries) {
    const current = map.get(entry.callerUid) ?? {
      callerUid: entry.callerUid,
      label: entry.label,
      total: 0,
      ok: 0,
      rejected: 0,
      error: 0,
      busy: 0,
      lastAt: entry.at,
    }
    current.total += 1
    current[entry.status] += 1
    if (entry.at >= current.lastAt) {
      current.lastAt = entry.at
      current.label = entry.label
    }
    map.set(entry.callerUid, current)
  }
  return [...map.values()].sort((a, b) => b.lastAt - a.lastAt)
}

const readAuditLog = async (
  stateDirectory: string,
  options: { limit?: number; caller?: string } = {},
): Promise<AuditReport> => {
  const all = await readAllAuditEntries(stateDirectory)
  const filter = options.caller?.trim().toLowerCase()
  const matched = filter
    ? all.filter(
        (entry) =>
          entry.callerUid.toLowerCase() === filter || entry.label.toLowerCase().includes(filter),
      )
    : all
  const limit = Math.max(1, Math.min(options.limit ?? 20, MAX_AUDIT_ENTRIES))
  return {
    totalEntries: matched.length,
    callers: summarizeCallers(matched),
    entries: matched.slice(-limit).reverse(),
  }
}

export {
  addCallerGrant,
  appendAuditEntry,
  auditLogPath,
  ensureGrants,
  findActiveGrants,
  grantsFilePath,
  hostConfigPath,
  openConversationStore,
  readAuditLog,
  readGrants,
  readHostConfig,
  revokeCallerGrant,
  saveHostAuth,
  writeGrants,
  writeHostConfig,
}
export type { ConversationRow, ConversationStore, RequestRow }
