import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'
import { chromium } from '@playwright/test'

const client = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const output = resolve(client, '../../output/playwright/avatar-actions-contact.png')
const built = await build({
  configFile: false,
  logLevel: 'silent',
  root: client,
  resolve: { alias: { '@': resolve(client, 'src') } },
  build: {
    write: false,
    minify: false,
    lib: {
      entry: resolve(client, 'src/engine/avatar.ts'),
      name: 'AvatarRuntime',
      formats: ['iife'],
    },
  },
})
const bundle = (Array.isArray(built) ? built[0] : built).output.find(
  (entry) => entry.type === 'chunk',
)
if (!bundle) throw new Error('AvatarService browser bundle was not generated.')
const sources = await Promise.all(
  Array.from({ length: 8 }, async (_, index) => ({
    name: `avatar-${index + 1}`,
    url: `data:image/png;base64,${(await readFile(resolve(client, `src/plugins/skins/default/assets/avatar-${index + 1}.png`))).toString('base64')}`,
  })),
)
const browser = await chromium.launch({ headless: true })
try {
  const page = await browser.newPage()
  await page.setContent('<!doctype html><html><body></body></html>')
  await page.addScriptTag({ content: bundle.code })
  const result = await page.evaluate(async (sources) => {
    const contact = globalThis.document.createElement('canvas')
    contact.width = 560
    contact.height = 4 * 364
    const preview = contact.getContext('2d')
    preview.fillStyle = '#f3e7d3'
    preview.fillRect(0, 0, contact.width, contact.height)
    preview.imageSmoothingEnabled = false
    const reports = []
    for (const [index, source] of sources.entries()) {
      const image = new globalThis.Image()
      image.src = source.url
      await image.decode()
      let generated
      const frames = new Map()
      const scene = {
        textures: {
          exists: (key) => key === source.name,
          get: () => ({
            get: () => ({ source: { image }, cutX: 0, cutY: 0, cutWidth: 32, cutHeight: 48 }),
          }),
          addCanvas: (_key, canvas) => {
            generated = canvas
            return {
              has: (name) => frames.has(name),
              add: (name, ...bounds) => frames.set(name, bounds),
              setFilter() {},
            }
          },
        },
      }
      new globalThis.AvatarRuntime.AvatarService().ensureDefaultActionSheet(scene, source.name, 0)
      if (!generated || frames.size !== 20)
        throw new Error(`${source.name}: expected 20 generated frames.`)
      const context = generated.getContext('2d')
      const hashes = []
      for (let frame = 0; frame < 20; frame++) {
        const pixels = context.getImageData(
          (frame % 4) * 64,
          Math.floor(frame / 4) * 64,
          64,
          64,
        ).data
        let hash = 2166136261
        let opaque = 0
        for (let offset = 0; offset < pixels.length; offset++) {
          hash = Math.imul(hash ^ pixels[offset], 16777619)
          if (offset % 4 === 3 && pixels[offset] > 0) opaque++
        }
        if (!opaque) throw new Error(`${source.name}: frame ${frame} is empty.`)
        hashes.push(hash >>> 0)
      }
      for (let row = 0; row < 5; row++) {
        if (new Set(hashes.slice(row * 4, row * 4 + 4)).size < 2)
          throw new Error(`${source.name}: action row ${row} has no animation.`)
      }
      const x = (index % 2) * 280 + 12
      const y = Math.floor(index / 2) * 364
      preview.fillStyle = '#493524'
      preview.font = '15px sans-serif'
      preview.fillText(`${source.name} · idle / walk / interact / farm / celebrate`, x, y + 20, 256)
      preview.drawImage(generated, x, y + 32)
      reports.push({ outfit: source.name, frames: frames.size, animatedRows: 5 })
    }
    return { png: contact.toDataURL('image/png'), reports }
  }, sources)
  await mkdir(dirname(output), { recursive: true })
  await writeFile(output, Buffer.from(result.png.split(',')[1], 'base64'))
  console.info(JSON.stringify({ reports: result.reports, output }, null, 2))
} finally {
  await browser.close()
}
