import { useState, useSyncExternalStore, type FormEvent } from 'react'
import {
  AssetLibraryService,
  DELETE_FIELD,
  SERVER_TIME,
  type SessionPort,
  type User,
} from '@/kernel/sdk.ts'
import { resolveAsset } from '@/shared/assets/asset-library.helper.ts'
import { normalizeAvatarPresetId } from '@/shared/lobby/avatar-presets.catalog.ts'
import { isModularAvatarId } from '@/shared/lobby/modular-avatar.helper.ts'
import { avatarPayload } from './profile.helper.ts'

const useProfileDraft = (user: User, session: SessionPort, onSaved: () => void) => {
  const { avatar } = user
  const [name, setName] = useState(user.displayName)
  const [statusText, setStatusText] = useState(user.statusText ?? '')
  const [presetId, setPresetId] = useState(() =>
    isModularAvatarId(avatar.presetId) ? '' : normalizeAvatarPresetId(avatar.presetId),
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
  const [presetChosen, setPresetChosen] = useState(false)
  const [mountChosen, setMountChosen] = useState(false)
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
      const mountedAvatar = { ...avatar }
      if (nextAvatar.mountAssetId) mountedAvatar.mountAssetId = nextAvatar.mountAssetId
      else delete mountedAvatar.mountAssetId
      await session.data.update(
        { collection: 'members', id: user.uid },
        {
          displayName: name.trim(),
          statusText: statusText.trim(),
          ...(presetChosen ? { avatar: nextAvatar, appearanceRef: DELETE_FIELD } : {}),
          ...(!presetChosen && mountChosen ? { avatar: mountedAvatar } : {}),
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
    setPresetChosen(true)
    setAssetId('')
    setLegacyImage('')
    setActionAssetId('')
  }

  const choosePreset = (id: string) => {
    setPresetId(id)
    setPresetChosen(true)
    clearImage()
    setActionAssetId('')
  }

  const selectMount = (id: string) => {
    setMountChosen(true)
    setMountAssetId(id)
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
    selectMount,
    clearImage,
    setMountAssetId: selectMount,
    imageUrl: user.appearanceRef ? null : (resolveAsset(library, assetId)?.imageUrl ?? legacyImage),
    mountUrl: resolveAsset(library, mountAssetId)?.imageUrl,
    error,
    setError,
    save,
  }
}

export { useProfileDraft }
