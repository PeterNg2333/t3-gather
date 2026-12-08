import { execFileSync } from 'node:child_process'
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
const STATE_DIR = path.join(REPO_ROOT, '.state')
const PRIVATE_SNAPSHOT_OUT = path.join(STATE_DIR, 'private-snapshot.json')

const EMAIL_PATTERN = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi
const EXTERNAL_URL_PATTERN = /^https?:\/\//i
const ENCRYPTION_MAGIC = 'GATHER-ENC-V1'

const deriveKey = (passphrase, salt) => scryptSync(passphrase, salt, 32)

const encryptSnapshot = (plainJsonText, passphrase) => {
  const salt = randomBytes(16)
  const iv = randomBytes(12)
  const key = deriveKey(passphrase, salt)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const encrypted = Buffer.concat([cipher.update(plainJsonText, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return JSON.stringify(
    {
      format: ENCRYPTION_MAGIC,
      salt: salt.toString('base64'),
      iv: iv.toString('base64'),
      tag: tag.toString('base64'),
      ciphertext: encrypted.toString('base64'),
    },
    null,
    2,
  )
}

const decryptSnapshot = (encryptedText, passphrase) => {
  const envelope = JSON.parse(encryptedText)
  if (envelope.format !== ENCRYPTION_MAGIC) {
    throw new Error(`Unsupported encrypted snapshot format: ${envelope.format ?? 'unknown'}`)
  }
  const salt = Buffer.from(envelope.salt, 'base64')
  const iv = Buffer.from(envelope.iv, 'base64')
  const tag = Buffer.from(envelope.tag, 'base64')
  const ciphertext = Buffer.from(envelope.ciphertext, 'base64')
  const key = deriveKey(passphrase, salt)
  const decipher = createDecipheriv('aes-256-gcm', key, iv)
  decipher.setAuthTag(tag)
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8')
}

const isEncryptedEnvelope = (text) => {
  try {
    const parsed = JSON.parse(text)
    return parsed && typeof parsed === 'object' && parsed.format === ENCRYPTION_MAGIC
  } catch {
    return false
  }
}

const IDENTITY_TEXT_KEYS = new Set(['displayname', 'actorname', 'statustext'])

const sanitizeString = (value, uidRewrite, keyName = '') => {
  const lowerKey = keyName.toLowerCase()
  if (lowerKey === 'body' || lowerKey === 'lastmessagetext' || lowerKey === 'message') {
    return '[redacted team message]'
  }
  if (EXTERNAL_URL_PATTERN.test(value)) {
    return ''
  }
  if (IDENTITY_TEXT_KEYS.has(lowerKey)) {
    return lowerKey === 'statustext' ? 'Working in Gather' : 'Player'
  }
  let next = value
  for (const [rawUid, safeToken] of uidRewrite.entries()) {
    if (rawUid.length >= 6 && next.includes(rawUid)) {
      next = next.replaceAll(rawUid, safeToken)
    }
  }
  return next.replace(EMAIL_PATTERN, (match) => {
    const lower = match.toLowerCase()
    return lower.endsWith('@example.com') || lower.endsWith('@team.example.com')
      ? lower
      : 'redacted@team.example.com'
  })
}

const sanitizeRecursive = (value, uidRewrite, keyName = '') => {
  if (typeof value === 'string') {
    return sanitizeString(value, uidRewrite, keyName)
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeRecursive(item, uidRewrite, keyName))
  }
  if (value && typeof value === 'object') {
    const result = {}
    for (const [key, entry] of Object.entries(value)) {
      const nextKey = sanitizeString(key, uidRewrite)
      result[nextKey] = sanitizeRecursive(entry, uidRewrite, key)
    }
    return result
  }
  return value
}

const sanitizeSnapshot = (rawSnapshot) => {
  const uidRewrite = new Map()
  const accounts = []
  const rawAccounts = Array.isArray(rawSnapshot.accounts) ? rawSnapshot.accounts : []

  rawAccounts.forEach((account, index) => {
    const alias = `player${index + 1}`
    for (const rawId of [account.uid, account.sub]) {
      if (typeof rawId === 'string' && rawId.length > 0) {
        uidRewrite.set(rawId, `{{uid:${alias}}}`)
      }
    }
    accounts.push({
      alias,
      sub: `seed-sub-${alias}`,
      email: `${alias}@team.example.com`,
      displayName: `Player ${index + 1}`,
    })
  })

  const rawMembers = rawSnapshot.firestore?.members ?? {}
  for (const rawUid of Object.keys(rawMembers)) {
    if (!uidRewrite.has(rawUid) && !rawUid.startsWith('{{uid:')) {
      const alias = `player${accounts.length + 1}`
      uidRewrite.set(rawUid, `{{uid:${alias}}}`)
      accounts.push({
        alias,
        sub: `seed-sub-${alias}`,
        email: `${alias}@team.example.com`,
        displayName: `Player ${accounts.length}`,
      })
    }
  }

  const sanitizedFirestore = sanitizeRecursive(rawSnapshot.firestore ?? {}, uidRewrite)
  const sanitizedRtdb = sanitizeRecursive(rawSnapshot.rtdb ?? {}, uidRewrite)

  if (sanitizedFirestore.members) {
    let idx = 0
    for (const member of Object.values(sanitizedFirestore.members)) {
      idx += 1
      if (member && typeof member === 'object') {
        member.displayName = `Player ${idx}`
        if (typeof member.statusText === 'string') {
          member.statusText = 'Working in Gather'
        }
      }
    }
  }

  return {
    schemaVersion: 1,
    description: 'Sanitized production-shape snapshot with zero personal information.',
    accounts,
    firestore: sanitizedFirestore,
    rtdb: sanitizedRtdb,
  }
}

const validateSnapshotStructure = (snapshot) => {
  if (!snapshot || typeof snapshot !== 'object') {
    throw new Error('Snapshot JSON must be an object.')
  }
  if (!Array.isArray(snapshot.accounts) || snapshot.accounts.length === 0) {
    throw new Error('Snapshot JSON must include a non-empty accounts array.')
  }
  if (!snapshot.firestore || typeof snapshot.firestore !== 'object') {
    throw new Error('Snapshot JSON must include a firestore object.')
  }
}

const pullFromPrivateRepo = ({ repo, filePath, ref }) => {
  const query = ref ? `?ref=${encodeURIComponent(ref)}` : ''
  const endpoint = `repos/${repo}/contents/${filePath}${query}`
  const rawBase64 = execFileSync('gh', ['api', endpoint, '--jq', '.content'], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
  }).trim()
  return Buffer.from(rawBase64.replace(/\s+/g, ''), 'base64').toString('utf8')
}

const parseCli = (argv) => {
  const [command, ...rest] = argv
  const options = {}
  for (let i = 0; i < rest.length; i += 1) {
    const arg = rest[i]
    if (arg.startsWith('--') && rest[i + 1] && !rest[i + 1].startsWith('--')) {
      options[arg.slice(2)] = rest[i + 1]
      i += 1
    } else if (arg.startsWith('--')) {
      options[arg.slice(2)] = true
    }
  }
  return { command, options }
}

const runPull = (options) => {
  const repo = options.repo ?? process.env.GATHER_PRIVATE_SNAPSHOT_REPO
  const filePath = options.path ?? process.env.GATHER_PRIVATE_SNAPSHOT_PATH ?? 'snapshot.json'
  const ref = options.ref ?? process.env.GATHER_PRIVATE_SNAPSHOT_REF ?? ''
  const localFile = options.file ?? ''

  let rawText
  if (localFile) {
    const resolved = path.resolve(REPO_ROOT, localFile)
    if (!existsSync(resolved)) {
      throw new Error(`Local snapshot file not found: ${resolved}`)
    }
    rawText = readFileSync(resolved, 'utf8')
  } else if (repo) {
    rawText = pullFromPrivateRepo({ repo, filePath, ref })
  } else {
    throw new Error(
      'Set GATHER_PRIVATE_SNAPSHOT_REPO (e.g. Owner/t3-gather-private-data) or pass --file <path>.',
    )
  }

  if (isEncryptedEnvelope(rawText)) {
    const key = process.env.GATHER_SNAPSHOT_KEY
    if (!key) {
      throw new Error('Snapshot is encrypted. Set GATHER_SNAPSHOT_KEY before pulling.')
    }
    rawText = decryptSnapshot(rawText, key)
  }

  const parsed = JSON.parse(rawText)
  validateSnapshotStructure(parsed)
  mkdirSync(STATE_DIR, { recursive: true })
  writeFileSync(PRIVATE_SNAPSHOT_OUT, `${JSON.stringify(parsed, null, 2)}\n`, 'utf8')
  console.log(
    `Saved private snapshot to .state/private-snapshot.json (${parsed.accounts.length} accounts). This path is gitignored and blocked from commits.`,
  )
}

const runSanitize = (options) => {
  if (!options.input || !options.output) {
    throw new Error('Usage: snapshot-tools.mjs sanitize --input <raw.json> --output <safe.json>')
  }
  const inputPath = path.resolve(REPO_ROOT, options.input)
  const outputPath = path.resolve(REPO_ROOT, options.output)
  const raw = JSON.parse(readFileSync(inputPath, 'utf8'))
  const sanitized = sanitizeSnapshot(raw)
  validateSnapshotStructure(sanitized)
  mkdirSync(path.dirname(outputPath), { recursive: true })
  writeFileSync(outputPath, `${JSON.stringify(sanitized, null, 2)}\n`, 'utf8')
  console.log(`Wrote sanitized snapshot to ${path.relative(REPO_ROOT, outputPath)}.`)
}

const runEncrypt = (options) => {
  if (!options.input || !options.output) {
    throw new Error('Usage: snapshot-tools.mjs encrypt --input <plain.json> --output <out.enc>')
  }
  const key = process.env.GATHER_SNAPSHOT_KEY
  if (!key) {
    throw new Error('Set GATHER_SNAPSHOT_KEY before encrypting a snapshot.')
  }
  const rawText = readFileSync(path.resolve(REPO_ROOT, options.input), 'utf8')
  validateSnapshotStructure(JSON.parse(rawText))
  const encrypted = encryptSnapshot(rawText, key)
  const outputPath = path.resolve(REPO_ROOT, options.output)
  mkdirSync(path.dirname(outputPath), { recursive: true })
  writeFileSync(outputPath, `${encrypted}\n`, 'utf8')
  console.log(`Encrypted snapshot written to ${path.relative(REPO_ROOT, outputPath)}.`)
}

const isDirectExecution =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)

if (isDirectExecution) {
  const { command, options } = parseCli(process.argv.slice(2))
  if (command === 'pull') {
    runPull(options)
  } else if (command === 'sanitize') {
    runSanitize(options)
  } else if (command === 'encrypt') {
    runEncrypt(options)
  } else {
    console.error('Usage: snapshot-tools.mjs <pull|sanitize|encrypt> [options]')
    process.exit(1)
  }
}

export {
  decryptSnapshot,
  encryptSnapshot,
  isEncryptedEnvelope,
  sanitizeSnapshot,
  validateSnapshotStructure,
}
