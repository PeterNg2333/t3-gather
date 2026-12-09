import { createHash } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { chromium, type Page } from '@playwright/test'
import { signInAs } from '../support/auth.ts'
import {
  createPayloads,
  databaseWrite,
  manifestFor,
  ownerIds,
  putDocument,
  putPayload,
  seedScene,
  setMembers,
  type Payload,
} from './c6-benchmark.ts'

type TimedWork = { kind: string; start: number; end: number }
type LongTask = { start: number; duration: number }
type Probe = {
  liveTextures: number
  peakTextures: number
  createdTextures: number
  deletedTextures: number
  longTasks: LongTask[]
  imageWork: TimedWork[]
  gpuUploads: TimedWork[]
}

const outputDir = resolve('.docs/c6-perf')
const outputPath = resolve(process.env.C6_TARGET_OUTPUT ?? '.docs/c6-perf/targeted.json')
const baseURL = 'http://127.0.0.1:5174'
const owner = ownerIds[0]
const cpuThrottle = Number(process.env.C6_CPU_THROTTLE ?? 4)

const installProbe = async (page: Page): Promise<void> => {
  await page.context().addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'deviceMemory', {
      configurable: true,
      get: () => 4,
    })
    const probe: Probe = {
      liveTextures: 0,
      peakTextures: 0,
      createdTextures: 0,
      deletedTextures: 0,
      longTasks: [],
      imageWork: [],
      gpuUploads: [],
    }
    Object.defineProperty(globalThis, '__c6TargetProbe', { value: probe })
    const observer = new PerformanceObserver((list) => {
      for (const entry of list.getEntries())
        if (entry.duration >= 50)
          probe.longTasks.push({ start: entry.startTime, duration: entry.duration })
    })
    observer.observe({ type: 'longtask', buffered: true })

    const originalBitmap = globalThis.createImageBitmap
    globalThis.createImageBitmap = ((...args: unknown[]) => {
      const start = performance.now()
      const result = Reflect.apply(originalBitmap, globalThis, args) as Promise<ImageBitmap>
      return result.finally(() =>
        probe.imageWork.push({ kind: 'createImageBitmap', start, end: performance.now() }),
      )
    }) as typeof createImageBitmap

    const descriptor = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src')
    if (descriptor?.get && descriptor.set)
      Object.defineProperty(HTMLImageElement.prototype, 'src', {
        configurable: true,
        enumerable: descriptor.enumerable,
        get: descriptor.get,
        set(this: HTMLImageElement, value: string) {
          if (value.startsWith('blob:')) {
            const start = performance.now()
            let finished = false
            const finish = () => {
              if (finished) return
              finished = true
              probe.imageWork.push({ kind: 'blobImage', start, end: performance.now() })
            }
            this.addEventListener('load', finish, { once: true })
            this.addEventListener('error', finish, { once: true })
          }
          descriptor.set?.call(this, value)
        },
      })

    const created = new WeakSet<WebGLTexture>()
    for (const prototype of [WebGLRenderingContext.prototype, WebGL2RenderingContext.prototype]) {
      const create = prototype.createTexture
      const remove = prototype.deleteTexture
      const upload = prototype.texImage2D
      prototype.createTexture = function () {
        const texture = create.call(this)
        if (texture && !created.has(texture)) {
          created.add(texture)
          probe.createdTextures += 1
          probe.liveTextures += 1
          probe.peakTextures = Math.max(probe.peakTextures, probe.liveTextures)
        }
        return texture
      }
      prototype.deleteTexture = function (texture) {
        if (texture && created.has(texture)) {
          created.delete(texture)
          probe.deletedTextures += 1
          probe.liveTextures -= 1
        }
        return remove.call(this, texture)
      }
      prototype.texImage2D = function (
        this: WebGLRenderingContext | WebGL2RenderingContext,
        ...args: unknown[]
      ) {
        const start = performance.now()
        const result = Reflect.apply(upload, this, args) as void
        const end = performance.now()
        if (end - start >= 1) probe.gpuUploads.push({ kind: 'texImage2D', start, end })
        return result
      } as typeof prototype.texImage2D
    }
  })
}

const readProbe = (page: Page): Promise<Probe> =>
  page.evaluate(() => Reflect.get(globalThis, '__c6TargetProbe') as Probe)

const playerX = async (page: Page): Promise<number> =>
  Number(await page.locator('[aria-label="Office floor"]').getAttribute('data-player-x'))

const moveToX = async (page: Page, target: number, key: 'ArrowLeft' | 'ArrowRight') => {
  await page.locator('[aria-label="Office floor"] canvas').focus()
  await page.keyboard.down(key)
  try {
    const deadline = Date.now() + 10_000
    while (Date.now() < deadline) {
      const x = await playerX(page)
      if (key === 'ArrowRight' ? x >= target : x <= target) return x
      await delay(200)
    }
    throw new Error(`Player could not reach x=${target}; stopped at x=${await playerX(page)}`)
  } finally {
    await page.keyboard.up(key)
  }
}

const payloadPathsFromRequest = (url: string, body: string): string[] => {
  if (!url.includes('Listen/channel')) return []
  const result: string[] = []
  for (const [key, raw] of new URLSearchParams(body)) {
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
    for (const path of paths)
      if (typeof path === 'string' && path.includes('/payloads/')) result.push(path)
  }
  return result
}

const createVersionTwo = async (payloads: readonly Payload[]): Promise<void> => {
  const changed = payloads.map((payload) => {
    if (payload.id !== 'down-idle-base' && payload.id !== 'down-idle-extra') return payload
    const replacement = payloads.find(
      (candidate) => candidate.id === payload.id.replace('down', 'up'),
    )
    if (!replacement) throw new Error(`Missing replacement for ${payload.id}`)
    return { ...replacement, id: payload.id }
  })
  const manifest = { ...manifestFor(owner, changed), versionId: 'v2' }
  const totalBytes = changed.reduce((sum, payload) => sum + payload.bytes.byteLength, 0)
  await putDocument(`personalAppearances/${owner}/versions/s1`, {
    packageId: manifest.packageId,
    versionId: manifest.versionId,
    ownerUid: owner,
    state: 'ready',
    payloadCount: changed.length,
    totalBytes,
    changedPayloadId: 'down-idle-base',
    manifestJson: JSON.stringify(manifest),
  })
  for (let index = 0; index < changed.length; index += 4)
    await Promise.all(changed.slice(index, index + 4).map((item) => putPayload(owner, item, 's1')))
  await putDocument(`personalAppearances/${owner}`, {
    activeSlot: 's1',
    previousSlot: 's0',
    candidateSlot: null,
    revision: 2,
  })
  await putDocument(`members/${owner}`, {
    displayName: 'C6 benchmark 01',
    avatar: { presetId: 'default' },
    appearanceRef: {
      source: 'personal',
      ownerUid: owner,
      packageId: manifest.packageId,
      versionId: 'v2',
    },
    createdAt: Date.now(),
    updatedAt: Date.now(),
  })
}

const main = async (): Promise<void> => {
  await mkdir(outputDir, { recursive: true })
  const browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: [
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
      '--js-flags=--max-old-space-size=128',
    ],
  })
  const results: Record<string, unknown> = {
    browser: browser.version(),
    cpuThrottle,
    cases: {},
  }
  const cases: Record<string, unknown> = results.cases as Record<string, unknown>
  const errors: string[] = []
  try {
    const payloads = await createPayloads(browser)
    results.payloadHash = createHash('sha256')
      .update(payloads.map((payload) => payload.sha256).join(','))
      .digest('hex')
    await seedScene(payloads)
    await setMembers(false)
    const context = await browser.newContext({
      baseURL,
      viewport: { width: 390, height: 320 },
      deviceScaleFactor: 2,
    })
    await context.addInitScript(() => {
      localStorage.setItem('t3-personal-appearance-cache-enabled', 'true')
      localStorage.setItem('t3-personal-extra-frames', 'true')
    })
    const page = await context.newPage()
    await installProbe(page)
    page.on('pageerror', (error) => errors.push(error.message))
    const session = await context.newCDPSession(page)
    await session.send('Network.enable')
    await session.send('Emulation.setCPUThrottlingRate', { rate: cpuThrottle })
    await session.send('Emulation.setHardwareConcurrencyOverride', { hardwareConcurrency: 4 })
    const payloadRequests: { path: string; at: number }[] = []
    session.on('Network.requestWillBeSent', (event) => {
      for (const path of payloadPathsFromRequest(event.request.url, event.request.postData ?? ''))
        payloadRequests.push({ path, at: Date.now() })
    })
    try {
      await page.goto(baseURL)
      await signInAs(page, 'alice')
      await page.locator('[aria-label="Office floor"][data-scene-ready="true"]').waitFor()
      await page.waitForFunction(
        () =>
          document
            .querySelector('[aria-label="Office floor"]')
            ?.getAttribute('data-players')
            ?.split(',').length === 25,
      )
      const baselineTextures = (await readProbe(page)).liveTextures
      await databaseWrite(`pos/${owner}`, { x: 17, y: 10, f: 'down', m: false, t: Date.now() })
      const baselineStart = await page.evaluate(() => performance.now())
      await delay(8_000)
      const baselineEnd = await page.evaluate(() => performance.now())

      const loadStart = await page.evaluate(() => performance.now())
      const priorImageWork = (await readProbe(page)).imageWork.length
      const loadRequestStart = payloadRequests.length
      await setMembers(true, 1)
      await page.waitForFunction(
        ({ base, workCount }) => {
          const probe = Reflect.get(globalThis, '__c6TargetProbe') as Probe
          return probe.liveTextures >= base + 2 && probe.imageWork.length >= workCount + 4
        },
        { base: baselineTextures, workCount: priorImageWork },
        { timeout: 25_000 },
      )
      const loadEnd = await page.evaluate(() => performance.now())
      if (payloadRequests.length - loadRequestStart < 2)
        throw new Error('The image load probe did not observe both personal payload requests.')
      await page.screenshot({ path: resolve(outputDir, 'targeted-v1.png') })
      const afterLoad = await readProbe(page)
      const baselineTasks = afterLoad.longTasks.filter(
        (task) => task.start >= baselineStart && task.start < baselineEnd,
      )
      const loadTasks = afterLoad.longTasks.filter(
        (task) => task.start >= loadStart && task.start < loadEnd,
      )
      const overlapping = loadTasks.filter((task) =>
        afterLoad.imageWork.some(
          (work) => task.start < work.end && task.start + task.duration > work.start,
        ),
      )
      cases.imageLoad = {
        baselineWindowMs: baselineEnd - baselineStart,
        loadWindowMs: loadEnd - loadStart,
        baselineTasks,
        loadTasks,
        imageWork: afterLoad.imageWork.filter(
          (work) => work.start >= loadStart && work.start < loadEnd,
        ),
        gpuUploads: afterLoad.gpuUploads.filter(
          (work) => work.start >= loadStart && work.start < loadEnd,
        ),
        overlappingLongTasks: overlapping,
        baselineTextures,
        loadedTextures: afterLoad.liveTextures,
        payloadRequestPaths: payloadRequests.slice(loadRequestStart).map((entry) => entry.path),
      }
      if (process.env.C6_IMAGE_ONLY === 'true') return

      const turnStart = payloadRequests.length
      for (const facing of ['right', 'left', 'up', 'down', 'left', 'right', 'down'] as const) {
        await databaseWrite(`pos/${owner}`, { f: facing, m: false, t: Date.now() })
        await delay(350)
      }
      await delay(4_000)
      cases.fastTurns = {
        directions: 7,
        requestPaths: payloadRequests.slice(turnStart).map((entry) => entry.path),
        textures: (await readProbe(page)).liveTextures,
        pageErrors: [...errors],
      }

      await setMembers(true, 1)
      await databaseWrite(`pos/${owner}`, { x: 17, y: 10, f: 'down', m: false, t: Date.now() })
      await delay(1_000)
      const beforeOffscreen = (await readProbe(page)).liveTextures
      const offscreenRequestStart = payloadRequests.length
      await databaseWrite(`pos/${owner}`, { x: 35, y: 10, f: 'down', m: false, t: Date.now() })
      await delay(3_500)
      const beforeFiveSeconds = (await readProbe(page)).liveTextures
      await delay(3_000)
      const afterSixSeconds = (await readProbe(page)).liveTextures
      await databaseWrite(`pos/${owner}`, { x: 17, y: 10, f: 'down', m: false, t: Date.now() })
      await delay(3_000)
      const afterOffscreenReturn = (await readProbe(page)).liveTextures
      cases.offscreenRetention = {
        beforeOffscreen,
        beforeFiveSeconds,
        afterSixSeconds,
        afterOffscreenReturn,
        requestPaths: payloadRequests.slice(offscreenRequestStart).map((entry) => entry.path),
        pageErrors: [...errors],
      }

      await databaseWrite(`pos/${owner}`, { x: 16, y: 8, f: 'down', m: false, t: Date.now() })
      await delay(2_000)
      const beforeLeave = (await readProbe(page)).liveTextures
      const cameraRequestStart = payloadRequests.length
      const startX = await playerX(page)
      const farX = await moveToX(page, startX + 8, 'ArrowRight')
      await delay(6_500)
      const afterRetention = (await readProbe(page)).liveTextures
      const returnX = await moveToX(page, startX + 0.5, 'ArrowLeft')
      await delay(4_000)
      const afterReturn = (await readProbe(page)).liveTextures
      cases.cameraRevisit = {
        startX,
        farX,
        returnX,
        beforeLeave,
        afterRetention,
        afterReturn,
        requestPaths: payloadRequests.slice(cameraRequestStart).map((entry) => entry.path),
        pageErrors: [...errors],
      }

      await delay(2_000)
      await page.setViewportSize({ width: 900, height: 500 })
      await databaseWrite(`pos/${owner}`, { x: 17, y: 10, f: 'down', m: false, t: Date.now() })
      await delay(2_000)
      await page.screenshot({ path: resolve(outputDir, 'targeted-v1.png') })
      const versionStart = payloadRequests.length
      const beforeVersion = (await readProbe(page)).liveTextures
      await createVersionTwo(payloads)
      await page.waitForFunction(() =>
        document
          .querySelector('[aria-label="Office floor"]')
          ?.getAttribute('data-players')
          ?.includes('c6-perf-01'),
      )
      await delay(8_000)
      const afterVersion = (await readProbe(page)).liveTextures
      await page.screenshot({ path: resolve(outputDir, 'targeted-v2.png') })
      cases.versionChange = {
        beforeVersion,
        afterVersion,
        requestPaths: payloadRequests.slice(versionStart).map((entry) => entry.path),
        pageErrors: [...errors],
      }

      const contextState = await page.evaluate(async () => {
        const canvas = document.querySelector<HTMLCanvasElement>(
          '[aria-label="Office floor"] canvas',
        )
        const gl = canvas?.getContext('webgl2') ?? canvas?.getContext('webgl')
        if (!gl || !canvas) return { available: false, lost: false, restored: false }
        const extension = gl.getExtension('WEBGL_lose_context')
        if (!extension) return { available: false, lost: false, restored: false }
        const restoredEvent = new Promise<boolean>((resolveResult) => {
          canvas.addEventListener('webglcontextrestored', () => resolveResult(true), { once: true })
          setTimeout(() => resolveResult(false), 8_000)
        })
        extension.loseContext()
        const lost = gl.isContextLost()
        await new Promise((resolveResult) => setTimeout(resolveResult, 1_000))
        extension.restoreContext()
        return {
          available: true,
          lost,
          restored: await restoredEvent,
          lostAfterRestore: gl.isContextLost(),
        }
      })
      await delay(5_000)
      const afterContext = await readProbe(page)
      const screenshot = await page.screenshot({
        path: resolve(outputDir, 'targeted-context-restored.png'),
      })
      const floorPixel = await page.evaluate(async (base64) => {
        const blob = await (await fetch(`data:image/png;base64,${base64}`)).blob()
        const image = await createImageBitmap(blob)
        const canvas = document.createElement('canvas')
        canvas.width = 1
        canvas.height = 1
        const context = canvas.getContext('2d')
        if (!context) throw new Error('Could not sample the restored floor.')
        context.drawImage(image, 200, 300, 1, 1, 0, 0, 1, 1)
        return [...context.getImageData(0, 0, 1, 1).data].slice(0, 3)
      }, screenshot.toString('base64'))
      cases.contextLoss = {
        ...contextState,
        floorPixel,
        liveTextures: afterContext.liveTextures,
        createdTextures: afterContext.createdTextures,
        sceneReady: await page
          .locator('[aria-label="Office floor"]')
          .getAttribute('data-scene-ready'),
        pageErrors: [...errors],
      }
      if (!contextState.restored || contextState.lostAfterRestore)
        throw new Error('The WebGL context did not recover.')
      if (floorPixel.reduce((sum, channel) => sum + channel, 0) / 3 < 100)
        throw new Error('The floor did not redraw after WebGL restoration.')
    } finally {
      await context.close()
    }
  } finally {
    results.pageErrors = errors
    await writeFile(outputPath, JSON.stringify(results, null, 2))
    await browser.close()
  }
  console.info(JSON.stringify(results, null, 2))
}

await main()
process.exit(0)
