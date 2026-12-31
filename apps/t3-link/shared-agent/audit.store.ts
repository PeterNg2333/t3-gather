import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { isRecord } from '../json.helper.ts'

const MAX_AUDIT_ENTRIES = 500
const DEFAULT_AUDIT_LIMIT = 30
const MAX_PREVIEW_CHARS = 120

type AuditStatus = 'ok' | 'error' | 'busy' | 'rejected'

interface AuditEntry {
  readonly at: number
  readonly callerUid: string
  readonly grantId: string | null
  readonly label: string
  readonly conversationId: string | null
  readonly requestId: string
  readonly questionPreview: string
  readonly status: AuditStatus
  readonly durationMs: number
  readonly error?: string
}

interface CallerAuditSummary {
  readonly callerUid: string
  readonly label: string
  readonly total: number
  readonly ok: number
  readonly rejected: number
  readonly errors: number
  readonly lastAt: string
}

interface AuditLogReport {
  readonly total: number
  readonly summary: readonly CallerAuditSummary[]
  readonly entries: readonly (Omit<AuditEntry, 'at'> & { readonly at: string })[]
}

const VALID_STATUSES = new Set<AuditStatus>(['ok', 'error', 'busy', 'rejected'])

const auditFilePath = (stateDirectory: string): string => join(stateDirectory, 'audit.jsonl')

const sanitizePreview = (text: string): string =>
  text.replace(/\s+/g, ' ').trim().slice(0, MAX_PREVIEW_CHARS)

const parseAuditLine = (line: string): AuditEntry | null => {
  if (!line.trim()) return null
  let raw: unknown
  try {
    raw = JSON.parse(line)
  } catch {
    return null
  }
  if (!isRecord(raw)) return null
  if (
    typeof raw.at !== 'number' ||
    typeof raw.callerUid !== 'string' ||
    (raw.grantId !== null && typeof raw.grantId !== 'string') ||
    typeof raw.label !== 'string' ||
    (raw.conversationId !== null && typeof raw.conversationId !== 'string') ||
    typeof raw.requestId !== 'string' ||
    typeof raw.questionPreview !== 'string' ||
    typeof raw.status !== 'string' ||
    !VALID_STATUSES.has(raw.status as AuditStatus) ||
    typeof raw.durationMs !== 'number'
  ) {
    return null
  }
  const error = typeof raw.error === 'string' && raw.error ? raw.error : undefined
  return {
    at: raw.at,
    callerUid: raw.callerUid,
    grantId: raw.grantId,
    label: raw.label,
    conversationId: raw.conversationId,
    requestId: raw.requestId,
    questionPreview: raw.questionPreview,
    status: raw.status as AuditStatus,
    durationMs: raw.durationMs,
    ...(error ? { error } : {}),
  }
}

const readAllEntries = async (stateDirectory: string): Promise<AuditEntry[]> => {
  try {
    const raw = await readFile(auditFilePath(stateDirectory), 'utf8')
    return raw
      .split(/\r?\n/)
      .map(parseAuditLine)
      .filter((entry): entry is AuditEntry => entry !== null)
  } catch {
    return []
  }
}

const appendAuditEntry = async (stateDirectory: string, entry: AuditEntry): Promise<void> => {
  const filePath = auditFilePath(stateDirectory)
  const existing = await readAllEntries(stateDirectory)
  const normalized: AuditEntry = {
    ...entry,
    questionPreview: sanitizePreview(entry.questionPreview),
    durationMs: Math.max(0, Math.round(entry.durationMs)),
  }
  const next = [...existing, normalized].slice(-MAX_AUDIT_ENTRIES)
  const content = `${next.map((item) => JSON.stringify(item)).join('\n')}\n`
  await mkdir(dirname(filePath), { recursive: true })
  await writeFile(filePath, content, { mode: 0o600 })
}

const matchesCaller = (entry: AuditEntry, filter: string): boolean => {
  const lower = filter.toLowerCase()
  return (
    entry.callerUid.toLowerCase() === lower ||
    (entry.grantId !== null && entry.grantId.toLowerCase() === lower) ||
    entry.label.toLowerCase().includes(lower)
  )
}

const summarizeCallers = (entries: readonly AuditEntry[]): CallerAuditSummary[] => {
  const byCaller = new Map<
    string,
    {
      callerUid: string
      label: string
      total: number
      ok: number
      rejected: number
      errors: number
      lastAt: number
    }
  >()
  for (const entry of entries) {
    const current = byCaller.get(entry.callerUid) ?? {
      callerUid: entry.callerUid,
      label: entry.label,
      total: 0,
      ok: 0,
      rejected: 0,
      errors: 0,
      lastAt: 0,
    }
    current.total += 1
    if (entry.status === 'ok') current.ok += 1
    else if (entry.status === 'rejected') current.rejected += 1
    else current.errors += 1
    if (entry.at >= current.lastAt) {
      current.lastAt = entry.at
      current.label = entry.label
    }
    byCaller.set(entry.callerUid, current)
  }
  return [...byCaller.values()]
    .sort((a, b) => b.lastAt - a.lastAt)
    .map((item) => ({
      callerUid: item.callerUid,
      label: item.label,
      total: item.total,
      ok: item.ok,
      rejected: item.rejected,
      errors: item.errors,
      lastAt: new Date(item.lastAt).toISOString(),
    }))
}

const readAuditLog = async (
  stateDirectory: string,
  options: { limit?: number; caller?: string } = {},
): Promise<AuditLogReport> => {
  const all = await readAllEntries(stateDirectory)
  const filter = options.caller?.trim()
  const filtered = filter ? all.filter((entry) => matchesCaller(entry, filter)) : all
  const rawLimit = options.limit ?? DEFAULT_AUDIT_LIMIT
  const limit = Math.min(MAX_AUDIT_ENTRIES, Math.max(1, Math.trunc(rawLimit)))
  const recent = filtered
    .slice(-limit)
    .reverse()
    .map((entry) => ({
      ...entry,
      at: new Date(entry.at).toISOString(),
    }))
  return {
    total: filtered.length,
    summary: summarizeCallers(filtered),
    entries: recent,
  }
}

export { MAX_AUDIT_ENTRIES, appendAuditEntry, auditFilePath, readAuditLog, sanitizePreview }
export type { AuditEntry, AuditLogReport, AuditStatus, CallerAuditSummary }
