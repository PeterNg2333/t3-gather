import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { randomUUID } from 'node:crypto'

export function openState(path) {
  mkdirSync(dirname(path), { recursive: true })
  const db = new DatabaseSync(path)
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS conversations (
      id TEXT PRIMARY KEY, context_hash TEXT NOT NULL, thread_id TEXT,
      turns INTEGER NOT NULL DEFAULT 0, owner TEXT, owner_pid INTEGER);
    CREATE TABLE IF NOT EXISTS requests (
      conversation TEXT NOT NULL REFERENCES conversations(id), id TEXT NOT NULL,
      question_hash TEXT NOT NULL, status TEXT NOT NULL, result TEXT,
      PRIMARY KEY(conversation, id));`)
  const owner = randomUUID()
  const get = id => db.prepare('SELECT * FROM conversations WHERE id=?').get(id)
  const request = (id, requestId) => db.prepare('SELECT * FROM requests WHERE conversation=? AND id=?').get(id, requestId)
  function atomic(fn) {
    db.exec('BEGIN IMMEDIATE')
    try { const result = fn(); db.exec('COMMIT'); return result } catch (error) { db.exec('ROLLBACK'); throw error }
  }
  return {
    get, request,
    acquire(id, contextHash) {
      return atomic(() => {
        db.prepare('INSERT OR IGNORE INTO conversations(id,context_hash) VALUES(?,?)').run(id, contextHash)
        const row = get(id)
        if (row.context_hash !== contextHash) throw new Error('The shared folder changed. Use a new conversationId.')
        if (row.owner && row.owner !== owner) {
          let alive = true
          try { process.kill(row.owner_pid, 0) } catch (error) { if (error.code === 'ESRCH') alive = false }
          if (alive) throw new Error('This conversation is being handled by another receiver. Retry later.')
        }
        db.prepare('UPDATE conversations SET owner=?,owner_pid=? WHERE id=?').run(owner, process.pid, id)
        return get(id)
      })
    },
    release(id) { db.prepare('UPDATE conversations SET owner=NULL,owner_pid=NULL WHERE id=? AND owner=?').run(id, owner) },
    reserve(id, requestId, hash) {
      db.prepare("INSERT INTO requests(conversation,id,question_hash,status) VALUES(?,?,?,'dispatching')").run(id, requestId, hash)
    },
    pending(id) { return db.prepare("SELECT * FROM requests WHERE conversation=? AND status='dispatching'").all(id) },
    setThread(id, threadId) { db.prepare('UPDATE conversations SET thread_id=? WHERE id=?').run(threadId, id) },
    complete(id, requestId, result) {
      atomic(() => {
        const change = db.prepare("UPDATE requests SET status='completed',result=? WHERE conversation=? AND id=? AND status='dispatching'")
          .run(JSON.stringify(result), id, requestId)
        if (change.changes) db.prepare('UPDATE conversations SET turns=turns+1 WHERE id=?').run(id)
      })
    },
    close() { db.close() },
  }
}
