import { createHash } from 'node:crypto'
import { execFile } from 'node:child_process'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { chromium, type Browser, type CDPSession, type Page } from '@playwright/test'
import { signInAs } from '../support/auth.ts'

type Layer = 'base' | 'extra'
type Phase = 'baseline' | 'cold' | 'warm'
type Payload = {
  id: string
  layer: Layer | 'thumbnail'
  mime: 'image/png' | 'image/webp'
  bytes: Buffer
  sha256: string
  width: number
  height: number
}
type Run = {
  viewport: { width: number; height: number }
  repeat: number
  phase: Phase
  readyMs: number
  frames: number
  p95FrameMs: number
  meanFrameMs: number
  longTasksOver50Ms: number
  maxLongTaskMs: number
  peakJsHeapBytes: number
  peakDomNodes: number
  peakWebglTextures: number | null
  liveWebglTextures: number | null
  personalDocumentRequests: number
  personalPayloadRequests: number
  personalEncodedNetworkBytes: number
  firestoreEncodedNetworkBytes: number
  totalEncodedNetworkBytes: number
  indexedDbBytes: number | null
  cacheSetting: string | null
  indexedDbPuts: number
  indexedDbErrors: number
  pageErrors: string[]
}

const projectId = 'demo-t3-gather'
const firestoreBase = `http://127.0.0.1:8080/v1/projects/${projectId}/databases/(default)/documents`
const databaseBase = `http://127.0.0.1:9000`
const namespace = `${projectId}-default-rtdb`
const baseURL = process.env.C6_BASE_URL ?? 'http://127.0.0.1:5174'
const assetRoot = resolve(
  process.env.C6_ASSET_ROOT ?? '.docs/c6-perf/elf-grove-lite/animations/elf_ranger',
)
const outputPath = resolve(process.env.C6_OUTPUT ?? '.docs/c6-perf/results.json')
const encodedRoot = resolve('.docs/c6-perf/encoded')
const execFileAsync = promisify(execFile)
const durationMs = Number(process.env.C6_DURATION_MS ?? 60_000)
const repeats = Number(process.env.C6_REPEATS ?? 3)
const throttle = Number(process.env.C6_CPU_THROTTLE ?? 4)
const heapCapMiB = Number(process.env.C6_HEAP_CAP_MIB ?? 512)
const viewports = [
  { width: 390, height: 320 },
  { width: 900, height: 500 },
].filter((viewport) =>
  process.env.C6_VIEWPORT_WIDTH ? viewport.width === Number(process.env.C6_VIEWPORT_WIDTH) : true,
)
const actorIds = Array.from(
  { length: 24 },
  (_, index) => `c6-perf-${String(index + 1).padStart(2, '0')}`,
)
const ownerIds = actorIds.slice(0, 8)
const adminHeaders = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }

const percentile = (values: readonly number[], fraction: number): number => {
  if (!values.length) return 0
  const sorted = [...values].sort((left, right) => left - right)
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * fraction) - 1)]
}

const firestoreValue = (value: unknown): object => {
  if (value === null) return { nullValue: null }
  if (typeof value === 'string') return { stringValue: value }
  if (typeof value === 'boolean') return { booleanValue: value }
  if (typeof value === 'number')
    return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value }
  if (Array.isArray(value)) return { arrayValue: { values: value.map(firestoreValue) } }
  if (typeof value === 'object')
    return {
      mapValue: {
        fields: Object.fromEntries(
          Object.entries(value).map(([key, item]) => [key, firestoreValue(item)]),
        ),
      },
    }
  throw new Error(`Unsupported Firestore value: ${typeof value}`)
}

const putDocument = async (path: string, data: Record<string, unknown>): Promise<void> => {
  const response = await fetch(`${firestoreBase}/${path}`, {
    method: 'PATCH',
    headers: adminHeaders,
    body: JSON.stringify({
      fields: Object.fromEntries(
        Object.entries(data).map(([key, value]) => [key, firestoreValue(value)]),
      ),
    }),
  })
  if (!response.ok)
    throw new Error(`Firestore ${path}: ${response.status} ${await response.text()}`)
}

const putPayload = async (ownerUid: string, payload: Payload, slot = 's0'): Promise<void> => {
  const path = `personalAppearances/${ownerUid}/versions/${slot}/payloads/${payload.id}`
  const response = await fetch(`${firestoreBase}/${path}`, {
    method: 'PATCH',
    headers: adminHeaders,
    body: JSON.stringify({
      fields: {
        id: { stringValue: payload.id },
        mime: { stringValue: payload.mime },
        sha256: { stringValue: payload.sha256 },
        bytes: { bytesValue: payload.bytes.toString('base64') },
      },
    }),
  })
  if (!response.ok) throw new Error(`Payload ${path}: ${response.status} ${await response.text()}`)
}

const databaseWrite = async (path: string, data: unknown): Promise<void> => {
  const response = await fetch(`${databaseBase}/${path}.json?ns=${namespace}`, {
    method: 'PATCH',
    headers: adminHeaders,
    body: JSON.stringify(data),
  })
  if (!response.ok) throw new Error(`Database ${path}: ${response.status} ${await response.text()}`)
}

const cropSheet = async (page: Page, source: Buffer): Promise<{ base: Buffer; extra: Buffer }> => {
  const result = await page.evaluate(async (base64) => {
    const image = new Image()
    image.src = `data:image/png;base64,${base64}`
    await image.decode()
    if (image.width !== 2016 || image.height !== 320)
      throw new Error(`Unexpected Elf Ranger sheet: ${image.width}x${image.height}`)
    const crop = (offset: number): string => {
      const canvas = document.createElement('canvas')
      canvas.width = 1008
      canvas.height = 320
      const context = canvas.getContext('2d')
      if (!context) throw new Error('Canvas 2D is unavailable')
      for (let frame = 0; frame < 4; frame += 1)
        context.drawImage(image, (frame * 2 + offset) * 252, 0, 252, 320, frame * 252, 0, 252, 320)
      return canvas.toDataURL('image/png').split(',')[1]
    }
    return { base: crop(0), extra: crop(1) }
  }, source.toString('base64'))
  return { base: Buffer.from(result.base, 'base64'), extra: Buffer.from(result.extra, 'base64') }
}

const createPayloads = async (browser: Browser): Promise<Payload[]> => {
  const page = await browser.newPage()
  const payloads: Payload[] = []
  await mkdir(encodedRoot, { recursive: true })
  try {
    for (const facing of ['down', 'up', 'right'] as const)
      for (const action of ['idle', 'walk'] as const) {
        const source = await readFile(
          resolve(assetRoot, facing, `elf_ranger_${facing}_${action}_sheet.png`),
        )
        const cropped = await cropSheet(page, source)
        for (const layer of ['base', 'extra'] as const) {
          const id = `${facing}-${action}-${layer}`
          const inputPath = resolve(encodedRoot, `${id}.png`)
          const outputFile = resolve(encodedRoot, `${id}.webp`)
          await writeFile(inputPath, cropped[layer])
          if (process.env.C6_REUSE_ENCODED !== 'true')
            await execFileAsync('ffmpeg', [
              '-y',
              '-loglevel',
              'error',
              '-i',
              inputPath,
              '-c:v',
              'libwebp',
              '-lossless',
              '1',
              '-compression_level',
              '6',
              '-q:v',
              '100',
              outputFile,
            ])
          const bytes = await readFile(outputFile)
          if (bytes.byteLength > 256 * 1024)
            throw new Error(`${id} exceeds the 256 KiB payload limit`)
          payloads.push({
            id,
            layer,
            mime: 'image/webp',
            bytes,
            sha256: createHash('sha256').update(bytes).digest('hex'),
            width: 1008,
            height: 320,
          })
        }
      }
    const source = await readFile(resolve(assetRoot, 'down', 'elf_ranger_down_idle_00.png'))
    const thumbnailBase64 = await page.evaluate(async (base64) => {
      const image = new Image()
      image.src = `data:image/png;base64,${base64}`
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = 64
      canvas.height = 64
      const context = canvas.getContext('2d')
      if (!context) throw new Error('Canvas 2D is unavailable')
      context.drawImage(image, 7, 0, 50, 64)
      return canvas.toDataURL('image/png').split(',')[1]
    }, source.toString('base64'))
    const bytes = Buffer.from(thumbnailBase64, 'base64')
    payloads.push({
      id: 'thumbnail',
      layer: 'thumbnail',
      mime: 'image/png',
      bytes,
      sha256: createHash('sha256').update(bytes).digest('hex'),
      width: 64,
      height: 64,
    })
  } finally {
    await page.close()
  }
  return payloads
}

const manifestFor = (ownerUid: string, payloads: readonly Payload[]) => {
  const clips: Record<string, Record<string, object>> = {}
  for (const action of ['idle', 'walk'] as const) {
    const durationMs = action === 'idle' ? 166 : 100
    const directions: Record<string, object> = { left: { mirrorOf: 'right' } }
    for (const facing of ['down', 'up', 'right'] as const) {
      const frame = (index: number, layer: Layer) => ({
        payloadId: `${facing}-${action}-${layer}`,
        cropRect: { x: index * 252, y: 0, w: 252, h: 320 },
        sourceSize: { w: 252, h: 320 },
        sourceOffset: { x: 0, y: 0 },
        footAnchor: { x: 126, y: 308 },
      })
      directions[facing] = {
        loop: true,
        base: Array.from({ length: 4 }, (_, index) => ({
          ...frame(index, 'base'),
          durationMs,
        })),
        extra: Array.from({ length: 4 }, (_, index) => ({
          ...frame(index, 'extra'),
          splitAtMs: Math.floor(durationMs / 2),
        })),
      }
    }
    clips[action] = directions
  }
  return {
    schemaVersion: 1,
    source: 'personal',
    packageId: 'elf-ranger-benchmark',
    versionId: 'v1',
    ownerUid,
    name: 'Elf Ranger benchmark',
    style: 'smooth',
    renderer: 'sprite',
    canvasSize: { w: 252, h: 320 },
    displayHeightTiles: 1.5,
    thumbnailId: 'thumbnail',
    payloads: payloads.map(({ id, layer, mime, bytes, sha256, width, height }) => ({
      id,
      layer,
      mime,
      byteLength: bytes.byteLength,
      width,
      height,
      sha256,
    })),
    clips,
  }
}

const memberFor = (index: number, personal: boolean, personalCount: number) => ({
  displayName: `C6 benchmark ${String(index + 1).padStart(2, '0')}`,
  avatar: { presetId: 'default' },
  ...(personal && index < personalCount
    ? {
        appearanceRef: {
          source: 'personal',
          ownerUid: ownerIds[index % ownerIds.length],
          packageId: 'elf-ranger-benchmark',
          versionId: 'v1',
        },
      }
    : {}),
  createdAt: Date.now(),
  updatedAt: Date.now(),
})

const setMembers = async (personal: boolean, personalCount = actorIds.length): Promise<void> => {
  for (let index = 0; index < actorIds.length; index += 4)
    await Promise.all(
      actorIds
        .slice(index, index + 4)
        .map((uid, offset) =>
          putDocument(`members/${uid}`, memberFor(index + offset, personal, personalCount)),
        ),
    )
}

const seedScene = async (payloads: readonly Payload[]): Promise<void> => {
  await setMembers(false)
  const statuses: Record<string, unknown> = {}
  const positions: Record<string, unknown> = {}
  const now = Date.now()
  actorIds.forEach((uid, index) => {
    const visible = index < 8
    const x = visible ? 12 + (index % 4) : 28 + (index % 2)
    const y = visible ? 7 + Math.floor(index / 4) : 8 + Math.floor((index - 8) / 2)
    statuses[uid] = {
      sessions: { bench: { location: { area: 'lobby' }, lastSeen: now, t3Active: false } },
      lastSeen: now,
    }
    positions[uid] = { x, y, f: 'down', m: false, t: now }
  })
  await Promise.all([databaseWrite('status', statuses), databaseWrite('pos', positions)])
  for (const ownerUid of ownerIds) {
    const manifest = manifestFor(ownerUid, payloads)
    const manifestJson = JSON.stringify(manifest)
    if (Buffer.byteLength(manifestJson) > 64 * 1024)
      throw new Error('Benchmark manifest exceeds 64 KiB')
    await putDocument(`personalAppearances/${ownerUid}`, {
      activeSlot: 's0',
      previousSlot: null,
      candidateSlot: null,
      revision: 1,
    })
    await putDocument(`personalAppearances/${ownerUid}/versions/s0`, {
      packageId: manifest.packageId,
      versionId: manifest.versionId,
      ownerUid,
      state: 'ready',
      payloadCount: payloads.length,
      totalBytes: payloads.reduce((sum, item) => sum + item.bytes.byteLength, 0),
      changedPayloadId: 'thumbnail',
      manifestJson,
    })
    for (let index = 0; index < payloads.length; index += 4)
      await Promise.all(payloads.slice(index, index + 4).map((item) => putPayload(ownerUid, item)))
  }
}

const installPageProbe = async (page: Page): Promise<void> => {
  await page.context().addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'deviceMemory', {
      configurable: true,
      get: () => 4,
    })
    const probe = {
      longTasks: [] as number[],
      liveTextures: 0,
      peakTextures: 0,
      indexedDbPuts: 0,
      indexedDbErrors: 0,
    }
    Object.defineProperty(globalThis, '__c6Bench', { value: probe, configurable: true })
    if (typeof PerformanceObserver !== 'undefined') {
      const observer = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) probe.longTasks.push(entry.duration)
      })
      observer.observe({ type: 'longtask', buffered: true })
    }
    const prototypes = [WebGLRenderingContext.prototype, WebGL2RenderingContext.prototype]
    const created = new WeakSet<WebGLTexture>()
    for (const prototype of prototypes) {
      const originalCreate = prototype.createTexture
      const originalDelete = prototype.deleteTexture
      prototype.createTexture = function () {
        const texture = originalCreate.call(this)
        if (texture && !created.has(texture)) {
          created.add(texture)
          probe.liveTextures += 1
          probe.peakTextures = Math.max(probe.peakTextures, probe.liveTextures)
        }
        return texture
      }
      prototype.deleteTexture = function (texture) {
        if (texture && created.has(texture)) {
          created.delete(texture)
          probe.liveTextures -= 1
        }
        return originalDelete.call(this, texture)
      }
    }
    const originalPut = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (value: unknown, key?: IDBValidKey) {
      probe.indexedDbPuts += 1
      const request =
        arguments.length === 1 ? originalPut.call(this, value) : originalPut.call(this, value, key!)
      request.addEventListener('error', () => {
        probe.indexedDbErrors += 1
      })
      return request
    }
  })
}

const readProbe = (page: Page) =>
  page.evaluate(() => {
    const probe = Reflect.get(globalThis, '__c6Bench') as
      | {
          longTasks: number[]
          liveTextures: number
          peakTextures: number
          indexedDbPuts: number
          indexedDbErrors: number
        }
      | undefined
    return probe ?? null
  })

const indexedDbBytes = (page: Page): Promise<number | null> =>
  page.evaluate(
    () =>
      new Promise<number | null>((resolveResult) => {
        void indexedDB
          .databases()
          .then((databases) => {
            if (!databases.some((database) => database.name === 't3-personal-appearance-cache')) {
              resolveResult(0)
              return
            }
            const request = indexedDB.open('t3-personal-appearance-cache', 1)
            request.onerror = () => resolveResult(null)
            request.onsuccess = () => {
              const database = request.result
              if (!database.objectStoreNames.contains('payloads')) {
                database.close()
                resolveResult(0)
                return
              }
              const transaction = database.transaction('payloads', 'readonly')
              const records = transaction.objectStore('payloads').getAll()
              records.onerror = () => resolveResult(null)
              records.onsuccess = () => {
                const rows = records.result as { bytes: number }[]
                resolveResult(rows.reduce((sum, row) => sum + row.bytes, 0))
                database.close()
              }
            }
          })
          .catch(() => resolveResult(null))
      }),
  )

const driveRoute = async (page: Page, until: number): Promise<void> => {
  const keys = ['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'] as const
  const floor = page.locator('[aria-label="Office floor"]')
  await floor.locator('canvas').focus()
  const initialX = Number(await floor.getAttribute('data-player-x'))
  let index = 0
  while (Date.now() < until - 800) {
    const key = keys[index % keys.length]
    await page.keyboard.down(key)
    await delay(Math.min(700, Math.max(0, until - Date.now())))
    if (index === 0) {
      const movedX = Number(await floor.getAttribute('data-player-x'))
      if (!Number.isFinite(initialX) || movedX <= initialX)
        throw new Error('The benchmark route did not move the player to the right.')
    }
    await page.keyboard.up(key)
    await delay(Math.min(300, Math.max(0, until - Date.now())))
    index += 1
  }
}

const sampleMetrics = async (session: CDPSession, until: number) => {
  let peakJsHeapBytes = 0
  let peakDomNodes = 0
  while (Date.now() < until) {
    const response = await session.send('Performance.getMetrics')
    const values = new Map(response.metrics.map((item) => [item.name, item.value]))
    peakJsHeapBytes = Math.max(peakJsHeapBytes, values.get('JSHeapUsedSize') ?? 0)
    peakDomNodes = Math.max(peakDomNodes, values.get('Nodes') ?? 0)
    await delay(Math.min(1000, Math.max(0, until - Date.now())))
  }
  return { peakJsHeapBytes, peakDomNodes }
}

const captureFrames = (page: Page, duration: number): Promise<number[]> =>
  page.evaluate(
    (runMs) =>
      new Promise<number[]>((resolveResult) => {
        const frames: number[] = []
        let previous = 0
        let handle = 0
        const tick = (time: number) => {
          if (previous > 0) frames.push(time - previous)
          previous = time
          handle = requestAnimationFrame(tick)
        }
        handle = requestAnimationFrame(tick)
        setTimeout(() => {
          cancelAnimationFrame(handle)
          resolveResult(frames)
        }, runMs)
      }),
    duration,
  )

const runPhase = async (
  page: Page,
  session: CDPSession,
  viewport: { width: number; height: number },
  repeat: number,
  phase: Phase,
): Promise<Run> => {
  const pageErrors: string[] = []
  const onPageError = (error: Error) => pageErrors.push(error.message)
  const onConsole = (message: { type(): string; text(): string }) => {
    if (
      process.env.C6_DIAGNOSTIC === 'true' &&
      (message.type() === 'warning' || message.text().includes('C6 cache put probe'))
    )
      console.info('PAGE', message.text().slice(0, 300))
  }
  page.on('pageerror', onPageError)
  page.on('console', onConsole)
  let personalDocumentRequests = 0
  let personalPayloadRequests = 0
  let personalEncodedNetworkBytes = 0
  let firestoreEncodedNetworkBytes = 0
  let totalEncodedNetworkBytes = 0
  const personalRequestIds = new Set<string>()
  const firestoreRequestIds = new Set<string>()
  const requestHandler = (event: {
    requestId: string
    request: { url: string; postData?: string }
  }) => {
    if (!event.request.url.startsWith('http://127.0.0.1:8080')) return
    firestoreRequestIds.add(event.requestId)
    const body = event.request.postData ?? ''
    if (event.request.url.includes('Listen/channel')) {
      const encoded = new URLSearchParams(body)
      for (const [key, raw] of encoded) {
        if (!key.endsWith('___data__')) continue
        let parsed: unknown
        try {
          parsed = JSON.parse(raw)
        } catch {
          continue
        }
        if (!parsed || typeof parsed !== 'object' || !('addTarget' in parsed)) continue
        const target = parsed.addTarget
        if (!target || typeof target !== 'object' || !('documents' in target)) continue
        const documents = target.documents
        if (!documents || typeof documents !== 'object' || !('documents' in documents)) continue
        const paths = documents.documents
        if (!Array.isArray(paths)) continue
        for (const path of paths) {
          if (typeof path !== 'string' || !path.includes('/personalAppearances/')) continue
          personalRequestIds.add(event.requestId)
          personalDocumentRequests += 1
          if (path.includes('/payloads/')) personalPayloadRequests += 1
        }
      }
    } else if (
      event.request.url.includes('documents:batchGet') &&
      body.includes('/personalAppearances/')
    ) {
      personalRequestIds.add(event.requestId)
      personalDocumentRequests += 1
      if (body.includes('/payloads/')) personalPayloadRequests += 1
    }
  }
  const finishedHandler = (event: { requestId: string; encodedDataLength: number }) => {
    totalEncodedNetworkBytes += event.encodedDataLength
    if (firestoreRequestIds.has(event.requestId))
      firestoreEncodedNetworkBytes += event.encodedDataLength
    if (personalRequestIds.has(event.requestId))
      personalEncodedNetworkBytes += event.encodedDataLength
  }
  session.on('Network.requestWillBeSent', requestHandler)
  session.on('Network.loadingFinished', finishedHandler)
  const navigationStart = Date.now()
  try {
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.locator('[aria-label="Office floor"][data-scene-ready="true"]').waitFor({
      timeout: 45_000,
    })
    await page.waitForFunction(
      () =>
        document
          .querySelector('[aria-label="Office floor"]')
          ?.getAttribute('data-players')
          ?.split(',').length === 25,
      undefined,
      { timeout: 45_000 },
    )
    const readyMs = Date.now() - navigationStart
    const until = Date.now() + durationMs
    const [frameTimes, metrics] = await Promise.all([
      captureFrames(page, durationMs),
      sampleMetrics(session, until),
      driveRoute(page, until),
    ]).then(([frames, sampled]) => [frames, sampled] as const)
    const probe = await readProbe(page)
    if (process.env.C6_DIAGNOSTIC === 'true') {
      console.info(
        'FLOOR',
        await page.locator('[aria-label="Office floor"]').evaluate((element) => ({
          x: element.getAttribute('data-player-x'),
          y: element.getAttribute('data-player-y'),
          players: element.getAttribute('data-players'),
        })),
      )
      await page.screenshot({ path: resolve('.docs/c6-perf', `${viewport.width}-${phase}.png`) })
    }
    const longTasks = probe?.longTasks.filter((duration) => duration >= 50) ?? []
    return {
      viewport,
      repeat,
      phase,
      readyMs,
      frames: frameTimes.length,
      p95FrameMs: percentile(frameTimes, 0.95),
      meanFrameMs: frameTimes.reduce((sum, value) => sum + value, 0) / (frameTimes.length || 1),
      longTasksOver50Ms: longTasks.length,
      maxLongTaskMs: Math.max(0, ...longTasks),
      peakJsHeapBytes: metrics.peakJsHeapBytes,
      peakDomNodes: metrics.peakDomNodes,
      peakWebglTextures: probe?.peakTextures ?? null,
      liveWebglTextures: probe?.liveTextures ?? null,
      personalDocumentRequests,
      personalPayloadRequests,
      personalEncodedNetworkBytes,
      firestoreEncodedNetworkBytes,
      totalEncodedNetworkBytes,
      indexedDbBytes: await indexedDbBytes(page),
      cacheSetting: await page.evaluate(() =>
        localStorage.getItem('t3-personal-appearance-cache-enabled'),
      ),
      indexedDbPuts: probe?.indexedDbPuts ?? 0,
      indexedDbErrors: probe?.indexedDbErrors ?? 0,
      pageErrors,
    }
  } finally {
    session.off('Network.requestWillBeSent', requestHandler)
    session.off('Network.loadingFinished', finishedHandler)
    page.off('pageerror', onPageError)
    page.off('console', onConsole)
  }
}

const main = async (): Promise<void> => {
  if (
    !Number.isFinite(durationMs) ||
    durationMs <= 0 ||
    !Number.isInteger(repeats) ||
    repeats <= 0 ||
    !Number.isInteger(heapCapMiB) ||
    heapCapMiB <= 0
  )
    throw new Error('C6_DURATION_MS, C6_REPEATS, and C6_HEAP_CAP_MIB must be positive')
  const browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: [
      '--enable-precise-memory-info',
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
      `--js-flags=--max-old-space-size=${heapCapMiB}`,
    ],
  })
  try {
    const payloads = await createPayloads(browser)
    console.info(
      `Prepared ${payloads.length} payloads, ${payloads.reduce((sum, item) => sum + item.bytes.length, 0)} bytes per smooth package`,
    )
    const checkPage = await browser.newPage()
    try {
      await checkPage.goto(baseURL)
      const problems = await checkPage.evaluate(
        async (manifest) => {
          const modulePath = '/src/shared/assets/appearance-package.dto.ts'
          const module = (await import(modulePath)) as {
            validateAppearanceManifest(input: unknown): string[]
          }
          return module.validateAppearanceManifest(manifest)
        },
        manifestFor(ownerIds[0], payloads),
      )
      if (problems.length) throw new Error(`Benchmark manifest is invalid: ${problems.join('; ')}`)
    } finally {
      await checkPage.close()
    }
    if (process.env.C6_SKIP_SEED !== 'true') await seedScene(payloads)
    const runs: Run[] = []
    for (const viewport of viewports)
      for (let repeat = 1; repeat <= repeats; repeat += 1) {
        await setMembers(false)
        const context = await browser.newContext({ viewport, deviceScaleFactor: 2 })
        await context.addInitScript(() => {
          localStorage.setItem('t3-personal-appearance-cache-enabled', 'true')
          localStorage.setItem('t3-personal-extra-frames', 'true')
        })
        const page = await context.newPage()
        await installPageProbe(page)
        const session = await context.newCDPSession(page)
        await session.send('Network.enable')
        await session.send('Performance.enable')
        await session.send('Emulation.setCPUThrottlingRate', { rate: throttle })
        await session.send('Emulation.setHardwareConcurrencyOverride', { hardwareConcurrency: 4 })
        try {
          await page.goto(baseURL)
          await signInAs(page, 'alice')
          for (const phase of ['baseline', 'cold', 'warm'] as const) {
            if (phase === 'cold') await setMembers(true)
            const run = await runPhase(page, session, viewport, repeat, phase)
            runs.push(run)
            await writeFile(
              outputPath,
              JSON.stringify({ browser: browser.version(), runs }, null, 2),
            )
            console.info(
              `${viewport.width}x${viewport.height} #${repeat} ${phase}: p95 ${run.p95FrameMs.toFixed(1)} ms, ${run.longTasksOver50Ms} long tasks, ${run.personalPayloadRequests} payload reads`,
            )
          }
        } finally {
          await context.close()
        }
      }
    await writeFile(
      outputPath,
      JSON.stringify(
        {
          browser: browser.version(),
          cpuThrottle: throttle,
          reportedDeviceMemoryGiB: 4,
          jsHeapCapMiB: heapCapMiB,
          deviceScaleFactor: 2,
          durationMs,
          repeats,
          assetSource: 'https://tinytileset.itch.io/elf-grove-lite',
          assetNote: 'Local benchmark only; not bundled or redistributed',
          payloadBytes: payloads.reduce((sum, item) => sum + item.bytes.length, 0),
          runs,
        },
        null,
        2,
      ),
    )
  } finally {
    await browser.close()
  }
}

export {
  actorIds,
  createPayloads,
  databaseWrite,
  manifestFor,
  ownerIds,
  putDocument,
  putPayload,
  seedScene,
  setMembers,
}
export type { Payload }

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await mkdir(resolve(outputPath, '..'), { recursive: true })
  await main()
}
