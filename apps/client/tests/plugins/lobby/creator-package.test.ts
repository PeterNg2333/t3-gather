import { afterEach, describe, expect, test, vi } from 'vitest'
import {
  buildCreatorPackage,
  compareCreatorVersion,
  exportProblems,
} from '@/plugins/lobby/animation-editor/creator-package.helper.ts'
import type { LiveDraft } from '@/plugins/lobby/animation-editor/creator-draft.hook.ts'
import { zipEntries } from '@/plugins/lobby/animation-editor/creator-zip.helper.ts'
import { validateAppearanceManifest } from '@/shared/assets/appearance-package.dto.ts'

const signature = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])
const source = () => {
  const file = new File([signature], 'processed.png', { type: 'image/png' })
  const originalFile = new File([new Uint8Array([255, 216, 255])], 'original.jpg', {
    type: 'image/jpeg',
  })
  return {
    id: 'source-1',
    file,
    image: {
      name: file.name,
      url: 'blob:source',
      width: 64,
      height: 64,
      bytes: file.size,
      mime: 'image/png' as const,
    },
    grid: { columns: 1, rows: 1, marginX: 0, marginY: 0, gapX: 0, gapY: 0 },
    originalFile,
    backgroundRemoved: true,
  }
}

const draft = (): LiveDraft => {
  const direct = () => ({ frames: [{ sourceId: 'source-1', cellIndex: 0, durationMs: 125 }] })
  return {
    name: 'Test character',
    packageId: 'test-character',
    promptNotes: '',
    versionId: 'v1',
    style: 'pixel',
    displayHeightTiles: 1.5,
    sources: [source()],
    clips: {
      idle: {
        down: direct(),
        up: direct(),
        right: direct(),
        left: { mirrorOf: 'right' },
      },
      walk: {
        down: direct(),
        up: direct(),
        right: direct(),
        left: { mirrorOf: 'right' },
      },
    },
  }
}

const archiveEntries = async (blob: Blob): Promise<Map<string, Uint8Array>> => {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  const view = new DataView(bytes.buffer)
  const entries = new Map<string, Uint8Array>()
  let offset = 0
  while (view.getUint32(offset, true) === 0x04034b50) {
    const size = view.getUint32(offset + 18, true)
    const nameSize = view.getUint16(offset + 26, true)
    const name = new TextDecoder().decode(bytes.subarray(offset + 30, offset + 30 + nameSize))
    const content = offset + 30 + nameSize
    entries.set(name, bytes.subarray(content, content + size))
    offset = content + size
  }
  expect(view.getUint32(offset, true)).toBe(0x02014b50)
  return entries
}

afterEach(() => vi.unstubAllGlobals())

describe('Creator package export', () => {
  test('writes standard ZIP headers and CRC for source files', async () => {
    const archive = await zipEntries([{ path: 'source.txt', blob: new Blob(['123456789']) }])
    const bytes = new Uint8Array(await archive.arrayBuffer())
    const view = new DataView(bytes.buffer)
    expect(view.getUint32(0, true)).toBe(0x04034b50)
    expect(view.getUint32(14, true)).toBe(0xcbf43926)
    expect(view.getUint32(bytes.byteLength - 22, true)).toBe(0x06054b50)
    expect((await archiveEntries(archive)).get('source.txt')).toEqual(
      new TextEncoder().encode('123456789'),
    )
  })

  test('allows reused directions but still rejects an invalid mirror and missing Stand', () => {
    const current = draft()
    expect(exportProblems(current)).toEqual([])
    delete current.clips.walk?.up
    expect(exportProblems(current)).toEqual([])
    current.clips.walk = { ...current.clips.walk, up: { mirrorOf: 'right' } }
    expect(exportProblems(current)).toContain('walk · up has an invalid mirror.')
    current.clips = { walk: draft().clips.walk }
    expect(exportProblems(current)).toContain('Add at least one Stand frame.')
  })

  test('exports a contract-valid manifest, separate PNG assets, thumbnail and original source', async () => {
    const close = vi.fn()
    const drawImage = vi.fn()
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn(async () => ({ width: 64, height: 64, close })),
    )
    vi.stubGlobal('document', {
      createElement: () => {
        const canvas = {
          width: 0,
          height: 0,
          getContext: () => ({ drawImage, imageSmoothingEnabled: true }),
          toBlob(callback: (blob: Blob | null) => void) {
            callback(
              new Blob([signature, new Uint8Array([canvas.width, canvas.height])], {
                type: 'image/png',
              }),
            )
          },
        }
        return canvas
      },
    })

    const current = draft()
    const result = await buildCreatorPackage(current)
    const entries = await archiveEntries(result.blob)
    const manifest = JSON.parse(new TextDecoder().decode(entries.get('appearance-manifest.json')))
    expect(validateAppearanceManifest(manifest)).toEqual([])
    expect(manifest.packageId).toBe('test-character')
    expect(manifest.clips.idle.left).toEqual({ mirrorOf: 'right' })
    expect(manifest.clips.walk.down.base[0]).toMatchObject({
      sourceSize: { w: 64, h: 64 },
      sourceOffset: { x: 0, y: 0 },
      footAnchor: { x: 32, y: 64 },
      cropRect: { x: 0, y: 0, w: 64, h: 64 },
    })
    expect(entries.has('assets/thumbnail.png')).toBe(true)
    expect(entries.has('sources/01-current.png')).toBe(true)
    expect(entries.has('sources/01-original.jpg')).toBe(true)
    const sources = JSON.parse(new TextDecoder().decode(entries.get('creator-sources.json')))
    expect(sources.sources[0]).toMatchObject({
      backgroundRemoved: true,
      original: 'sources/01-original.jpg',
    })
    for (const payload of manifest.payloads) {
      const bytes = entries.get(`assets/${payload.id}.png`)
      if (!bytes) throw new Error(`Missing asset ${payload.id}`)
      expect(bytes.byteLength).toBe(payload.byteLength)
      const digest = await crypto.subtle.digest('SHA-256', new Uint8Array(bytes))
      const hash = [...new Uint8Array(digest)]
        .map((byte) => byte.toString(16).padStart(2, '0'))
        .join('')
      expect(hash).toBe(payload.sha256)
    }
    expect(close).toHaveBeenCalledOnce()
    expect(drawImage).toHaveBeenCalledTimes(7)

    const previous = structuredClone(result.manifest)
    expect(compareCreatorVersion(result.manifest, previous).sameVersionConflict).toBe(false)
    previous.payloads[0].sha256 = '0'.repeat(64)
    expect(compareCreatorVersion(result.manifest, previous)).toMatchObject({
      changedPayloads: 1,
      sameVersionConflict: true,
    })
    previous.payloads[0].sha256 = result.manifest.payloads[0].sha256
    previous.payloads[0].assetKey = 'different-asset-key'
    expect(compareCreatorVersion(result.manifest, previous).sameVersionConflict).toBe(true)
    previous.versionId = 'older'
    expect(compareCreatorVersion(result.manifest, previous).sameVersionConflict).toBe(false)

    const front = current.clips.idle?.down
    const side = current.clips.walk?.right
    if (!front || !side) throw new Error('Missing fixture clips')
    current.clips = { idle: { down: front }, sit: { down: front } }
    const minimal = await buildCreatorPackage(current)
    expect(validateAppearanceManifest(minimal.manifest)).toEqual([])
    expect(minimal.manifest.payloads).toHaveLength(3)
    expect(minimal.manifest.clips.walk).toEqual(minimal.manifest.clips.idle)
    expect(minimal.manifest.clips.sit?.up).toEqual(minimal.manifest.clips.sit?.down)
    current.clips.walk = { right: side }
    const walking = await buildCreatorPackage(current)
    expect(validateAppearanceManifest(walking.manifest)).toEqual([])
    expect(walking.manifest.clips.walk.left).toEqual({ mirrorOf: 'right' })
    expect(walking.manifest.payloads).toHaveLength(4)
  })

  test('rejects a payload over 256 KiB and releases decoded source images', async () => {
    const close = vi.fn()
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn(async () => ({ width: 64, height: 64, close })),
    )
    vi.stubGlobal('document', {
      createElement: () => ({
        width: 0,
        height: 0,
        getContext: () => ({ drawImage: vi.fn(), imageSmoothingEnabled: true }),
        toBlob: (callback: (blob: Blob | null) => void) =>
          callback(new Blob([new Uint8Array(256 * 1024 + 1)], { type: 'image/png' })),
      }),
    })
    await expect(buildCreatorPackage(draft())).rejects.toThrow('payload limit is 256 KiB')
    expect(close).toHaveBeenCalledOnce()
  })

  test('keeps a common foot position when an eight-frame clip uses smaller cells from another source', async () => {
    const current = draft()
    const smaller: LiveDraft['sources'][number] = {
      ...source(),
      id: 'source-2',
      image: { ...source().image, name: 'small.png', width: 32, height: 48 },
      file: new File([signature], 'small.png', { type: 'image/png' }),
      originalFile: null,
    }
    current.sources.push(smaller)
    current.clips.walk = {
      ...current.clips.walk,
      up: {
        frames: Array.from({ length: 4 }, () => ({
          sourceId: 'source-2',
          cellIndex: 0,
          durationMs: 125,
        })),
        extra: Array.from({ length: 4 }, () => ({
          sourceId: 'source-1',
          cellIndex: 0,
          splitAtMs: 62,
        })),
      },
    }
    const close = vi.fn()
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn(async () => ({ width: 64, height: 64, close })),
    )
    vi.stubGlobal('document', {
      createElement: () => {
        const canvas = {
          width: 0,
          height: 0,
          getContext: () => ({ drawImage: vi.fn(), imageSmoothingEnabled: true }),
          toBlob: (callback: (blob: Blob | null) => void) =>
            callback(new Blob([signature], { type: 'image/png' })),
        }
        return canvas
      },
    })

    const result = await buildCreatorPackage(current)
    expect(validateAppearanceManifest(result.manifest)).toEqual([])
    const up = result.manifest.clips.walk.up
    if (!up || !('base' in up)) throw new Error('Missing direct walk up clip')
    expect(up.base[0]).toMatchObject({
      sourceOffset: { x: 16, y: 16 },
      footAnchor: { x: 32, y: 64 },
    })
    expect(up.extra?.[0]).toMatchObject({ splitAtMs: 62 })
    expect(result.manifest.payloads.find((payload) => payload.id === 'walk-up-extra')?.layer).toBe(
      'extra',
    )
    expect(close).toHaveBeenCalledTimes(2)
  })
})
