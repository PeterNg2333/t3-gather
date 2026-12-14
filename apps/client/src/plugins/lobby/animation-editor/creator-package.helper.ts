import {
  APPEARANCE_ACTIONS,
  APPEARANCE_FACINGS,
  APPEARANCE_LIMITS,
  validateAppearanceManifest,
  type AppearanceManifest,
} from '@/shared/assets/appearance-package.dto.ts'
import { appearanceHeight } from '@/shared/assets/appearance-size.helper.ts'
import {
  directClip,
  resolvedClip,
  validSourceCrops,
  type CreatorAction,
  type CreatorFacing,
} from './creator-draft.helper.ts'
import type { LiveDraft } from './creator-draft.hook.ts'
import {
  CreatorAtlas,
  canvasSizeFor,
  sha256Blob,
  sourceCell,
  type PackageEntry,
  type PackageStats,
} from './creator-atlas.helper.ts'
import { detectImageMime } from './source-image.helper.ts'
import { zipEntries } from './creator-zip.helper.ts'
import { completeAppearanceDirections } from './creator-direction.helper.ts'

interface CreatorPackage {
  blob: Blob
  thumbnail: Blob
  manifest: AppearanceManifest
  payloadBlobs: ReadonlyMap<string, Blob>
  stats: PackageStats
  originalCanvasSize: { w: number; h: number }
  warnings: string[]
}

const compareCreatorVersion = (current: AppearanceManifest, previous: AppearanceManifest) => {
  const changedDirections = APPEARANCE_ACTIONS.flatMap((action) =>
    APPEARANCE_FACINGS.filter(
      (facing) =>
        JSON.stringify(current.clips[action]?.[facing]) !==
        JSON.stringify(previous.clips[action]?.[facing]),
    ).map((facing) => `${action} · ${facing}`),
  )
  const previousPayloads = new Map(previous.payloads.map((payload) => [payload.id, payload]))
  const changedPayloads = current.payloads.filter((payload) => {
    const old = previousPayloads.get(payload.id)
    const fields = ['sha256', 'assetKey', 'mime', 'layer', 'byteLength', 'width', 'height'] as const
    return !old || fields.some((field) => payload[field] !== old[field])
  }).length
  const contentChanged = [
    changedDirections.length > 0,
    changedPayloads > 0,
    current.payloads.length !== previous.payloads.length,
    current.style !== previous.style,
    current.displayHeightTiles !== previous.displayHeightTiles,
    current.canvasSize.w !== previous.canvasSize.w,
    current.canvasSize.h !== previous.canvasSize.h,
    JSON.stringify(current.eventAliases) !== JSON.stringify(previous.eventAliases),
  ].some(Boolean)
  return {
    changedDirections,
    changedPayloads,
    sameVersionConflict: current.versionId === previous.versionId && contentChanged,
  }
}

const identifier = /^[A-Za-z0-9-]{1,64}$/
const sourceExtension = async (source: File): Promise<string> => {
  const mime = detectImageMime(new Uint8Array(await source.slice(0, 12).arrayBuffer()))
  if (mime === 'image/png') return 'png'
  if (mime === 'image/webp') return 'webp'
  if (mime === 'image/jpeg') return 'jpg'
  throw new Error(`Unsupported source format: ${source.name}`)
}

const validMirrorClip = (
  draft: LiveDraft,
  action: CreatorAction,
  facing: CreatorFacing,
  mirrorOf: 'left' | 'right',
): boolean => {
  const isSide = facing === 'left' || facing === 'right'
  return (
    isSide &&
    mirrorOf !== facing &&
    Boolean(directClip(draft.clips, action, mirrorOf)?.frames.length)
  )
}

const clipProblems = (draft: LiveDraft): string[] => {
  const problems: string[] = []
  let payloadCount = 1
  for (const action of APPEARANCE_ACTIONS) {
    for (const facing of APPEARANCE_FACINGS) {
      const clip = draft.clips[action]?.[facing]
      if (!clip) continue
      if ('mirrorOf' in clip) {
        if (!validMirrorClip(draft, action, facing, clip.mirrorOf))
          problems.push(`${action} · ${facing} has an invalid mirror.`)
        continue
      }
      payloadCount += 1 + (clip.extra ? 1 : 0)
      for (const frame of [...clip.frames, ...(clip.extra ?? [])]) {
        if (!sourceCell(draft.sources, frame.sourceId, frame.cellIndex))
          problems.push(`${action} · ${facing} references a missing source cell.`)
      }
      if (clip.extra && (clip.frames.length !== 4 || clip.extra.length !== 4))
        problems.push(`${action} · ${facing} needs four base and four extra frames.`)
    }
  }
  if (payloadCount > APPEARANCE_LIMITS.payloads)
    problems.push(`Too many image payloads (${payloadCount}/${APPEARANCE_LIMITS.payloads}).`)
  return problems
}

const exportProblems = (draft: LiveDraft): string[] => {
  const problems: string[] = []
  if (!draft.name.trim()) problems.push('Enter a name.')
  if (!identifier.test(draft.packageId))
    problems.push('Enter a package ID using 1–64 letters, numbers, or hyphens.')
  if (!identifier.test(draft.versionId))
    problems.push('Enter a version using 1–64 letters, numbers, or hyphens.')
  if (!draft.sources.length) problems.push('Import at least one source image.')
  if (
    !validSourceCrops(
      draft.sources.map((source) => ({
        id: source.id,
        width: source.image.width,
        height: source.image.height,
        grid: source.grid,
      })),
    )
  )
    problems.push('Fix a source grid that does not fit its image.')
  if (
    !APPEARANCE_FACINGS.some((facing) => resolvedClip(draft.clips, 'idle', facing)?.frames.length)
  )
    problems.push('Add at least one Stand frame.')
  problems.push(...clipProblems(draft))
  return [...new Set(problems)]
}

const appendSources = async (
  draft: LiveDraft,
  entries: PackageEntry[],
  stats: PackageStats,
): Promise<void> => {
  const sources = []
  for (const [index, source] of draft.sources.entries()) {
    const number = String(index + 1).padStart(2, '0')
    const current = `sources/${number}-current.${await sourceExtension(source.file)}`
    entries.push({ path: current, blob: source.file })
    stats.sourceBytes += source.file.size
    let original: string | undefined
    if (source.originalFile) {
      original = `sources/${number}-original.${await sourceExtension(source.originalFile)}`
      entries.push({ path: original, blob: source.originalFile })
      stats.sourceBytes += source.originalFile.size
    }
    sources.push({
      name: source.file.name,
      current,
      ...(original ? { originalName: source.originalFile?.name, original } : {}),
      backgroundRemoved: source.backgroundRemoved,
      grid: source.grid,
    })
  }
  entries.push({
    path: 'creator-sources.json',
    blob: new Blob([JSON.stringify({ name: draft.name, sources }, null, 2)], {
      type: 'application/json',
    }),
  })
}

const assetIndex = (manifest: AppearanceManifest): Blob =>
  new Blob(
    [
      JSON.stringify(
        {
          assets: Object.fromEntries(
            manifest.payloads.map((payload) => [
              payload.assetKey,
              { kind: 'image', url: `./assets/${payload.id}.png`, filter: manifest.style },
            ]),
          ),
        },
        null,
        2,
      ),
    ],
    { type: 'application/json' },
  )

const buildCreatorPackage = async (
  draft: LiveDraft,
  signal?: AbortSignal,
): Promise<CreatorPackage> => {
  signal?.throwIfAborted()
  const problems = exportProblems(draft)
  if (problems.length) throw new Error(problems[0])
  const originalCanvasSize = canvasSizeFor(draft)
  const namespace = (await sha256Blob(new Blob([`${draft.packageId}/${draft.versionId}`]))).slice(
    0,
    32,
  )
  const atlas = new CreatorAtlas(draft, originalCanvasSize, namespace, signal)
  const thumbnail = await atlas.render()
  const manifest: AppearanceManifest = {
    schemaVersion: 1,
    source: 'official',
    packageId: draft.packageId,
    versionId: draft.versionId,
    name: draft.name,
    style: draft.style,
    renderer: 'sprite',
    canvasSize: atlas.canvasSize,
    displayHeightTiles: appearanceHeight(draft.displayHeightTiles),
    thumbnailId: 'thumbnail',
    payloads: atlas.payloads,
    clips: completeAppearanceDirections(atlas.clips),
  }
  const errors = validateAppearanceManifest(manifest)
  if (errors.length) throw new Error(errors[0])
  const manifestBlob = new Blob([JSON.stringify(manifest, null, 2)], {
    type: 'application/json',
  })
  atlas.stats.manifestBytes = manifestBlob.size
  if (manifestBlob.size > APPEARANCE_LIMITS.manifestBytes)
    throw new Error('The manifest exceeds 64 KiB.')
  atlas.entries.unshift({ path: 'appearance-manifest.json', blob: manifestBlob })
  atlas.entries.push({ path: 'assets.json', blob: assetIndex(manifest) })
  await appendSources(draft, atlas.entries, atlas.stats)
  const blob = await zipEntries(atlas.entries)
  atlas.stats.zipBytes = blob.size
  return {
    blob,
    thumbnail,
    manifest,
    payloadBlobs: new Map(
      atlas.payloads.flatMap((payload) => {
        const entry = atlas.entries.find((item) => item.path === `assets/${payload.id}.png`)
        return entry ? [[payload.id, entry.blob] as const] : []
      }),
    ),
    stats: atlas.stats,
    originalCanvasSize,
    warnings: atlas.warnings,
  }
}

export { buildCreatorPackage, compareCreatorVersion, exportProblems, type CreatorPackage }
