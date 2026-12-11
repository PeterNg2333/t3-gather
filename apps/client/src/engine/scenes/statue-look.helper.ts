import type Phaser from 'phaser'
import type { AssetLoader } from '@/engine/asset-loader.ts'
import { normalizeAvatarSpec, type AvatarService } from '@/engine/avatar.ts'
import type { LobbyEntity } from '@/engine/types.ts'
import { actionFrame } from '@/shared/assets/action-pattern.helper.ts'
import type { AppearanceManifest, AppearanceRef } from '@/shared/assets/appearance-package.dto.ts'
import { selectAppearanceFrame } from '@/shared/assets/appearance-timeline.helper.ts'
import type { AssetSource } from '@/shared/assets/manifest.dto.ts'
import {
  findOfficialAppearance,
  validOfficialAppearances,
} from '@/shared/assets/official-appearance.catalog.ts'
import { runPersonalDecode } from '@/shared/assets/personal-decode-gate.ts'
import type { PersonalAppearanceReader } from '@/shared/assets/personal-appearance.reader.ts'
import type { LobbyTheme } from '@/shared/lobby/theme.dto.ts'
import { appearanceKey, personalAssetKey } from './personal-appearance-key.helper.ts'

type StatueLook = Pick<LobbyEntity, 'spec' | 'appearanceRef'>
type PackageRef = Exclude<AppearanceRef, { source: 'default' }>

interface StatueLookContext {
  scene: Phaser.Scene
  theme: LobbyTheme
  namespace: string
  loadNamespace: string
  assetLoader: AssetLoader
  avatars: AvatarService
  personal?: PersonalAppearanceReader
}

interface StatueFrame {
  frame: Phaser.Textures.Frame
  release(): void
}

const statueLookKey = ({ spec, appearanceRef }: StatueLook): string => {
  const ref = appearanceKey(appearanceRef)
  if (ref !== 'default') return ref
  const { presetId, customActionImageUrl, customImageUrl } = normalizeAvatarSpec(spec)
  return JSON.stringify([presetId, customActionImageUrl ?? null, customImageUrl ?? null])
}

const presetFrame = (
  scene: Phaser.Scene,
  theme: LobbyTheme,
  namespace: string,
  presetId: string,
): Phaser.Textures.Frame | null => {
  const preset = theme.avatars?.[presetId] ?? theme.avatars?.default
  const reference = preset && ('down' in preset ? preset.down : preset)
  if (!reference) return null
  if ('animation' in reference)
    return scene.anims.get(`${namespace}:${reference.animation}`)?.frames[0]?.frame ?? null
  const key = `${namespace}:${reference.asset}`
  if (!scene.textures.exists(key)) return null
  const texture = scene.textures.get(key)
  return texture.get(reference.frame ?? (texture.has('1') ? 1 : undefined))
}

const appearanceManifest = async (
  ref: PackageRef,
  context: StatueLookContext,
): Promise<AppearanceManifest | null> => {
  const manifest =
    ref.source === 'official'
      ? findOfficialAppearance(
          validOfficialAppearances(context.theme.appearancePackages ?? {}),
          ref,
        )
      : await context.personal?.manifest(ref)
  return manifest && manifest.versionId === ref.versionId ? manifest : null
}

type AppearancePayload = AppearanceManifest['payloads'][number]

const loadOfficialPayload = async (
  payload: AppearancePayload,
  context: StatueLookContext,
): Promise<string | null> => {
  const { assetKey } = payload
  const source = assetKey ? context.theme.appearanceAssets?.[assetKey] : undefined
  if (!assetKey || !source) return null
  const { scene, assetLoader, loadNamespace } = context
  await assetLoader.loadManifestNow(
    scene,
    { assets: { [assetKey]: source } },
    { namespace: loadNamespace },
  )
  return context.avatars.textureForAsset(assetKey, loadNamespace)
}

const loadPersonalPayload = async (
  ref: PackageRef,
  manifest: AppearanceManifest,
  payload: AppearancePayload,
  context: StatueLookContext,
): Promise<string | null> => {
  const blob = await context.personal?.payload(ref, payload.id, 'visible')
  if (!blob) return null
  const { scene, assetLoader, loadNamespace } = context
  const assetKey = personalAssetKey(ref, payload.id)
  const source: AssetSource = {
    kind: 'image',
    url: URL.createObjectURL(blob),
    filter: manifest.style,
  }
  try {
    await runPersonalDecode(() =>
      assetLoader.loadManifestNow(
        scene,
        { assets: { [assetKey]: source } },
        { namespace: loadNamespace },
      ),
    )
  } finally {
    URL.revokeObjectURL(source.url)
  }
  return context.avatars.textureForAsset(assetKey, loadNamespace)
}

const appearanceFrame = async (
  ref: PackageRef,
  context: StatueLookContext,
): Promise<StatueFrame | null> => {
  const manifest = await appearanceManifest(ref, context)
  const selected = manifest && selectAppearanceFrame(manifest, 'idle', 'down', 0, false)
  const payload = selected && manifest.payloads.find((item) => item.id === selected.frame.payloadId)
  if (!manifest || !selected || !payload) return null
  const textureKey =
    ref.source === 'official'
      ? await loadOfficialPayload(payload, context)
      : await loadPersonalPayload(ref, manifest, payload, context)
  const { scene } = context
  if (!textureKey || !scene.textures.exists(textureKey)) return null
  const { x, y, w, h } = selected.frame.cropRect
  const texture = scene.textures.get(textureKey)
  texture.add('statue', 0, x, y, w, h)
  return { frame: texture.get('statue'), release: () => scene.textures.remove(textureKey) }
}

const loadedImageFrame = async (
  scene: Phaser.Scene,
  avatars: AvatarService,
  load: Promise<string>,
  frameName?: number,
): Promise<StatueFrame> => {
  const key = await load
  return {
    frame: scene.textures.get(key).get(frameName),
    release: () => avatars.releaseTexture(scene, key),
  }
}

const loadStatueFrame = (
  look: StatueLook,
  context: StatueLookContext,
): Promise<StatueFrame | null> => {
  const { scene, avatars } = context
  const ref = look.appearanceRef
  if (ref && ref.source !== 'default') return appearanceFrame(ref, context)
  const spec = normalizeAvatarSpec(look.spec)
  if (spec.customActionImageUrl)
    return loadedImageFrame(
      scene,
      avatars,
      avatars.loadActionSheet(scene, spec.customActionImageUrl),
      actionFrame('idle', 0),
    )
  if (spec.customImageUrl)
    return loadedImageFrame(scene, avatars, avatars.loadCustomImage(scene, spec.customImageUrl))
  const frame = presetFrame(scene, context.theme, context.namespace, spec.presetId)
  return Promise.resolve(frame ? { frame, release: () => {} } : null)
}

export { loadStatueFrame, presetFrame, statueLookKey }
export type { StatueLook }
