import { randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import type { SharedAgentReply } from './types.ts'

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

interface StateStore {
  get(id: string): ConversationRow | undefined
  request(id: string, requestId: string): RequestRow | undefined
  acquire(id: string, contextHash: string): ConversationRow
  release(id: string): void
  reserve(id: string, requestId: string, questionHash: string): void
  pending(id: string): readonly RequestRow[]
  setThread(id: string, threadId: string): void
  complete(id: string, requestId: string, result: SharedAgentReply): void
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

const openState = (filePath: string): StateStore => {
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
          throw new Error('The shared folder changed. Use a new conversationId.')
        }
        if (row.owner && row.owner !== owner && isProcessAlive(row.owner_pid)) {
          throw new Error('This conversation is being handled by another receiver. Retry later.')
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

export { openState }
export type { ConversationRow, RequestRow, StateStore }
