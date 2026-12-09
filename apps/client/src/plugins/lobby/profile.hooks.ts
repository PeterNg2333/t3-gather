import { useState, useSyncExternalStore, type FormEvent } from 'react'
import {
  AssetLibraryService,
  DELETE_FIELD,
  SERVER_TIME,
  type SessionPort,
  type User,
} from '@/kernel/sdk.ts'
import { resolveAsset } from '@/shared/assets/asset-library.helper.ts'
import { avatarPayload } from './profile.helper.ts'

type ArtKind = 'actions' | 'mount'

const useProfileDraft = (user: User, session: SessionPort, onSaved: () => void) => {
  const { avatar } = user
  const [name, setName] = useState(user.displayName)
  const [statusText, setStatusText] = useState(user.statusText ?? '')
  const [presetId, setPresetId] = useState(
    avatar.presetId === 'default' ? 'avatar-1' : avatar.presetId,
  )
  const [saving, setSaving] = useState(false)
  const [assets] = useState(() => new AssetLibraryService(session.data, user.uid))
  const assetState = useSyncExternalStore(assets.subscribe, assets.get)
  const [assetId, setAssetId] = useState(avatar.assetId ?? '')
  const [actionAssetId, setActionAssetId] = useState(avatar.actionAssetId ?? '')
  const [mountAssetId, setMountAssetId] = useState(avatar.mountAssetId ?? '')
  const [legacyImage, setLegacyImage] = useState(
    avatar.assetId ? '' : (avatar.customImageUrl ?? ''),
  )
  const [artKind, setArtKind] = useState<ArtKind>('actions')
  const [presetChosen, setPresetChosen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { library } = assetState

  const save = async (event: FormEvent) => {
    event.preventDefault()
    if (!name.trim()) return
    setSaving(true)
    setError(null)
    try {
      const nextAvatar = avatarPayload(library, {
        presetId,
        assetId,
        actionAssetId,
        mountAssetId,
        legacyImage,
      })
      const appearanceChanged =
        nextAvatar.presetId !== (avatar.presetId === 'default' ? 'avatar-1' : avatar.presetId) ||
        nextAvatar.assetId !== avatar.assetId ||
        nextAvatar.actionAssetId !== avatar.actionAssetId ||
        nextAvatar.customImageUrl !== avatar.customImageUrl ||
        presetChosen
      await session.data.update(
        { collection: 'members', id: user.uid },
        {
          displayName: name.trim(),
          statusText: statusText.trim(),
          avatar: nextAvatar,
          ...(appearanceChanged && user.appearanceRef ? { appearanceRef: DELETE_FIELD } : {}),
          updatedAt: SERVER_TIME,
        },
      )
      onSaved()
    } catch (error) {
      setError(error instanceof Error ? error.message : String(error))
    } finally {
      setSaving(false)
    }
  }

  const clearImage = () => {
    setAssetId('')
    setLegacyImage('')
  }

  const choosePreset = (id: string) => {
    setPresetId(id)
    setPresetChosen(true)
    clearImage()
    setActionAssetId('')
  }

  const select = (id: string) => {
    if (artKind === 'actions') setActionAssetId(id)
    else setMountAssetId(id)
  }

  return {
    name,
    setName,
    statusText,
    setStatusText,
    presetId,
    choosePreset,
    saving,
    assets,
    assetState,
    artKind,
    setArtKind,
    select,
    clearImage,
    setActionAssetId,
    setMountAssetId,
    hasActions: Boolean(actionAssetId && resolveAsset(library, actionAssetId)),
    imageUrl: user.appearanceRef ? null : (resolveAsset(library, assetId)?.imageUrl ?? legacyImage),
    mountUrl: resolveAsset(library, mountAssetId)?.imageUrl,
    error,
    setError,
    save,
  }
}

export { useProfileDraft }
export type { ArtKind }
