import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const REPO_ROOT = path.resolve(ROOT_DIR, '../..')
const DEFAULT_SNAPSHOT = path.join(ROOT_DIR, 'seeds', 'prod-like.snapshot.json')
const PRIVATE_SNAPSHOT = path.join(REPO_ROOT, '.state', 'private-snapshot.json')
const DEFAULT_PROJECT = process.env.GCLOUD_PROJECT ?? 'demo-t3-gather'
const AUTH_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '127.0.0.1:9099'
const FIRESTORE_HOST = process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080'
const DATABASE_HOST = process.env.FIREBASE_DATABASE_EMULATOR_HOST ?? '127.0.0.1:9000'

const ALL_CROP_IDS = [
  'radish',
  'carrot',
  'corn',
  'strawberry',
  'sunflower',
  'watermelon',
  'pumpkin',
  'rose',
  'tomato',
  'eggplant',
  'cosmos',
  'marigold',
  'daisy',
  'tulip',
  'lavender',
]

const emptyCropRecord = (overrides = {}) => {
  const record = {}
  for (const cropId of ALL_CROP_IDS) {
    record[cropId] = overrides[cropId] ?? 0
  }
  return record
}

const createPlot = (index, unlocked, planted, now) => {
  const match = planted.find((item) => item.index === index)
  return {
    id: `plot-${index}`,
    index,
    unlocked,
    soil: 'ordinary',
    cropId: match ? match.cropId : null,
    season: match ? 1 : 0,
    plantedAt: match ? Math.max(0, now + match.plantedOffsetMs) : 0,
    withered: false,
    reducedMs: 0,
    normalFertUsed: false,
    wateredAt: match ? Math.max(0, now + match.plantedOffsetMs) : 0,
    naturalWeedCleared: false,
    naturalPestCleared: false,
    sabotageWeeds: 0,
    sabotagePests: 0,
    sabotagedBySeats: 0,
    stolenCount: 0,
    stolenBySeats: 0,
  }
}

const buildFarmPlayer = (spec, uid, displayName, now) => {
  const dayKey = new Date(now).toISOString().slice(0, 10)
  const logCount = spec.fillLogs ?? 0
  const log = Array.from({ length: logCount }, (_, index) => ({
    id: `seed-log-${spec.alias}-${index}`,
    at: now - (logCount - index) * 60_000,
    kind: 'harvest',
    actorUid: uid,
    actorName: displayName,
    message: `Seeded harvest #${index + 1}`,
  }))
  const player = {
    uid,
    seat: spec.seat,
    displayName,
    coins: spec.coins,
    vouchers: spec.vouchers,
    xp: spec.xp,
    level: spec.level,
    seeds: emptyCropRecord(spec.seeds),
    barn: emptyCropRecord(spec.barn),
    items: {
      fertilizerNormal: 2,
      fertilizerFast: 1,
      fertilizerInstant: 0,
      dogFood: 1,
    },
    dog: { breed: 'none', fedUntil: 0 },
    dailyHelps: { dayKey: 0, count: 0 },
    t3Time: {
      lastHeartbeatAt: now,
      accruedMs: 0,
      dailyEarned: Math.min(spec.vouchers, 1200),
      dailyDayKey: dayKey,
    },
    plots: Array.from({ length: 18 }, (_, index) =>
      createPlot(index, index < spec.unlockedPlots, spec.planted ?? [], now),
    ),
    log,
  }
  if (spec.includeProduction) {
    player.production = {
      cow: true,
      cat: true,
      fedUntil: now + 1_800_000,
      milkReadyAt: now - 60_000,
      milk: spec.alias === 'maxed' ? 999 : 3,
      catPettedAt: now - 120_000,
      workshop: spec.alias === 'maxed' ? 2 : 1,
      job: null,
      products: {
        cream: spec.alias === 'maxed' ? 999 : 2,
        jam: spec.alias === 'maxed' ? 999 : 1,
        bouquet: 0,
      },
      fish: { carp: 2, trout: 1, koi: spec.alias === 'maxed' ? 999 : 0 },
      fishBook: spec.alias === 'maxed' ? 7 : 3,
      casts: spec.alias === 'maxed' ? 500 : 12,
      nextFishingAt: 0,
      decorations: spec.alias === 'maxed' ? ['windmill', 'gazebo'] : ['windmill'],
    }
  }
  if (spec.includeSocial) {
    player.social = {
      visits: 4,
      seenVisits: 4,
      lastSeenAt: now - 300_000,
    }
  }
  return player
}

const expandFarmRoom = (seedRoom, uidMap, accountMap, now) => {
  const players = {}
  for (const spec of seedRoom.players) {
    const uid = uidMap.get(spec.alias)
    const account = accountMap.get(spec.alias)
    if (!uid || !account) {
      throw new Error(`Unknown farm player alias in snapshot: ${spec.alias}`)
    }
    players[uid] = buildFarmPlayer(spec, uid, account.displayName, now)
  }
  return {
    gameId: 'qq-farm',
    roomId: 'team-farm',
    schemaVersion: 1,
    revision: seedRoom.revision,
    updatedAt: { __timestampOffsetMs: -120_000 },
    updatedBy: resolveStringTokens(seedRoom.updatedBy, uidMap),
    state: {
      schemaVersion: 1,
      players,
    },
  }
}

const resolveStringTokens = (value, uidMap) =>
  value
    .replace(/\{\{uid:([a-zA-Z0-9_-]+)\}\}/g, (_, alias) => {
      const uid = uidMap.get(alias)
      if (!uid) {
        throw new Error(`Unknown account alias in snapshot token: ${alias}`)
      }
      return uid
    })
    .replace(/\{\{dm:([a-zA-Z0-9_-]+):([a-zA-Z0-9_-]+)\}\}/g, (_, first, second) => {
      const uidA = uidMap.get(first)
      const uidB = uidMap.get(second)
      if (!uidA || !uidB) {
        throw new Error(`Unknown DM aliases in snapshot token: ${first}, ${second}`)
      }
      return `dm_${[uidA, uidB].sort().join('_')}`
    })

const resolveSnapshotValue = (value, uidMap, now) => {
  if (typeof value === 'string') {
    return resolveStringTokens(value, uidMap)
  }
  if (Array.isArray(value)) {
    return value.map((item) => resolveSnapshotValue(item, uidMap, now))
  }
  if (value && typeof value === 'object') {
    if (typeof value.__nowOffsetMs === 'number') {
      return Math.max(0, now + value.__nowOffsetMs)
    }
    if (typeof value.__timestampOffsetMs === 'number') {
      return { __firestoreTimestamp: new Date(now + value.__timestampOffsetMs).toISOString() }
    }
    if (typeof value.__timestamp === 'string') {
      return { __firestoreTimestamp: value.__timestamp }
    }
    const next = {}
    for (const [key, entry] of Object.entries(value)) {
      next[resolveStringTokens(key, uidMap)] = resolveSnapshotValue(entry, uidMap, now)
    }
    return next
  }
  return value
}

const toFirestoreValue = (value) => {
  if (value === null || value === undefined) {
    return { nullValue: null }
  }
  if (typeof value === 'boolean') {
    return { booleanValue: value }
  }
  if (typeof value === 'number') {
    return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value }
  }
  if (typeof value === 'string') {
    return { stringValue: value }
  }
  if (Array.isArray(value)) {
    return { arrayValue: { values: value.map(toFirestoreValue) } }
  }
  if (typeof value === 'object' && typeof value.__firestoreTimestamp === 'string') {
    return { timestampValue: value.__firestoreTimestamp }
  }
  const fields = {}
  for (const [key, entry] of Object.entries(value)) {
    if (entry !== undefined) {
      fields[key] = toFirestoreValue(entry)
    }
  }
  return { mapValue: { fields } }
}

const toFirestoreDocument = (data) => ({
  fields: toFirestoreValue(data).mapValue.fields,
})

const waitForEndpoint = async (url, label, timeoutMs = 20_000) => {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    try {
      await fetch(url)
      return
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 250))
    }
  }
  throw new Error(`Timed out waiting for ${label} at ${url}`)
}

const seedAuthAccount = async (account, authHost) => {
  const idToken = JSON.stringify({
    sub: account.sub,
    email: account.email,
    email_verified: true,
    name: account.displayName,
  })
  const postBody = new URLSearchParams({
    id_token: idToken,
    providerId: 'google.com',
  }).toString()
  const response = await fetch(
    `http://${authHost}/identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=demo-api-key`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        postBody,
        requestUri: 'http://127.0.0.1/',
        returnIdpCredential: true,
        returnSecureToken: true,
      }),
    },
  )
  if (!response.ok) {
    throw new Error(`Auth seed failed for ${account.email}: ${await response.text()}`)
  }
  const payload = await response.json()
  return payload.localId
}

const writeFirestoreDoc = async (docPath, data, { firestoreHost, projectId }) => {
  const url = `http://${firestoreHost}/v1/projects/${projectId}/databases/(default)/documents/${docPath}`
  const response = await fetch(url, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer owner',
    },
    body: JSON.stringify(toFirestoreDocument(data)),
  })
  if (!response.ok) {
    throw new Error(`Firestore seed failed for ${docPath}: ${await response.text()}`)
  }
}

const writeRtdbNode = async (nodePath, data, { databaseHost, projectId }) => {
  const url = `http://${databaseHost}/${nodePath}.json?ns=${projectId}-default-rtdb&access_token=owner`
  const response = await fetch(url, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  })
  if (!response.ok) {
    throw new Error(`RTDB seed failed for ${nodePath}: ${await response.text()}`)
  }
}

const resolveSnapshotPath = ({ preferPrivate = false, explicitFile = null } = {}) => {
  if (explicitFile) {
    return path.resolve(REPO_ROOT, explicitFile)
  }
  if (process.env.GATHER_SNAPSHOT_FILE) {
    return path.resolve(REPO_ROOT, process.env.GATHER_SNAPSHOT_FILE)
  }
  if (preferPrivate) {
    if (!existsSync(PRIVATE_SNAPSHOT)) {
      throw new Error(
        'Private snapshot not found at .state/private-snapshot.json. Run `pnpm snapshot:pull` first.',
      )
    }
    return PRIVATE_SNAPSHOT
  }
  return DEFAULT_SNAPSHOT
}

const seedEmulator = async ({
  snapshotPath,
  projectId = DEFAULT_PROJECT,
  authHost = AUTH_HOST,
  firestoreHost = FIRESTORE_HOST,
  databaseHost = DATABASE_HOST,
  now = Date.now(),
} = {}) => {
  const resolvedPath = snapshotPath ?? resolveSnapshotPath()
  if (!existsSync(resolvedPath)) {
    throw new Error(`Snapshot file not found: ${resolvedPath}`)
  }
  const snapshot = JSON.parse(readFileSync(resolvedPath, 'utf8'))
  await Promise.all([
    waitForEndpoint(`http://${authHost}/`, 'Auth emulator'),
    waitForEndpoint(`http://${firestoreHost}/`, 'Firestore emulator'),
    waitForEndpoint(`http://${databaseHost}/`, 'RTDB emulator'),
  ])

  const uidMap = new Map()
  const accountMap = new Map()
  for (const account of snapshot.accounts ?? []) {
    const uid = await seedAuthAccount(account, authHost)
    uidMap.set(account.alias, uid)
    accountMap.set(account.alias, account)
  }

  let docCount = 0
  const collections = snapshot.firestore ?? {}
  for (const [collectionName, docs] of Object.entries(collections)) {
    if (collectionName === 'subcollections') {
      continue
    }
    for (const [rawId, rawDoc] of Object.entries(docs)) {
      const docId = resolveStringTokens(rawId, uidMap)
      const expanded = rawDoc.__seedFarmRoom
        ? expandFarmRoom(rawDoc.__seedFarmRoom, uidMap, accountMap, now)
        : rawDoc
      const resolvedDoc = resolveSnapshotValue(expanded, uidMap, now)
      await writeFirestoreDoc(`${collectionName}/${docId}`, resolvedDoc, {
        firestoreHost,
        projectId,
      })
      docCount += 1
    }
  }

  for (const sub of collections.subcollections ?? []) {
    const docPath = resolveStringTokens(sub.path, uidMap)
    const resolvedDoc = resolveSnapshotValue(sub.data, uidMap, now)
    await writeFirestoreDoc(docPath, resolvedDoc, { firestoreHost, projectId })
    docCount += 1
  }

  let rtdbNodes = 0
  for (const [nodePath, rawData] of Object.entries(snapshot.rtdb ?? {})) {
    const resolvedData = resolveSnapshotValue(rawData, uidMap, now)
    await writeRtdbNode(resolveStringTokens(nodePath, uidMap), resolvedData, {
      databaseHost,
      projectId,
    })
    rtdbNodes += 1
  }

  return {
    snapshotPath: resolvedPath,
    accounts: uidMap.size,
    firestoreDocs: docCount,
    rtdbNodes,
  }
}

const parseArgs = (argv) => {
  let preferPrivate = false
  let explicitFile = null
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--private') {
      preferPrivate = true
    } else if (argv[i] === '--file' && argv[i + 1]) {
      explicitFile = argv[i + 1]
      i += 1
    }
  }
  return { preferPrivate, explicitFile }
}

const isDirectExecution =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)

if (isDirectExecution) {
  const options = parseArgs(process.argv.slice(2))
  const snapshotPath = resolveSnapshotPath(options)
  const summary = await seedEmulator({ snapshotPath })
  console.log(
    `Seeded emulator from ${path.relative(REPO_ROOT, summary.snapshotPath)} (${summary.accounts} accounts, ${summary.firestoreDocs} Firestore docs, ${summary.rtdbNodes} RTDB roots).`,
  )
}

export {
  DEFAULT_SNAPSHOT,
  PRIVATE_SNAPSHOT,
  expandFarmRoom,
  resolveSnapshotPath,
  resolveSnapshotValue,
  resolveStringTokens,
  seedEmulator,
  toFirestoreDocument,
  toFirestoreValue,
}
