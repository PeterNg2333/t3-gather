import { useState, useSyncExternalStore, type FormEvent } from 'react'
import {
  AssetLibraryService,
  DELETE_FIELD,
  SERVER_TIME,
  type SessionPort,
  type User,
} from '@/kernel/sdk.ts'
import { DATA_VALUES } from '@/shared/constants.ts'
import { LOBBY_CONFIG } from './constants.ts'
import { AssetLibraryPanel } from '@/shared/components/AssetLibraryPanel.tsx'
import { resolveAsset } from '@/shared/assets/asset-library.helper.ts'
import { NANO_BANANA_AVATAR_PROMPT } from '@/shared/assets/action-pattern.helper.ts'

const ProfileIdentityFields = ({
  name,
  statusText,
  onNameChange,
  onStatusChange,
}: {
  name: string
  statusText: string
  onNameChange(name: string): void
  onStatusChange(status: string): void
}) => (
  <>
    <label className="flex flex-col gap-1 text-sm">
      Display name
      <input
        value={name}
        onChange={(event) => onNameChange(event.target.value)}
        maxLength={DATA_VALUES.displayNameMaxLength}
        required
        className="rounded-lg bg-black/30 px-3 py-2 text-white"
      />
    </label>
    <label className="flex flex-col gap-1 text-sm">
      Personal status
      <textarea
        aria-label="Personal status"
        value={statusText}
        onChange={(event) => onStatusChange(event.target.value)}
        maxLength={DATA_VALUES.statusTextMaxLength}
        rows={2}
        placeholder="What are you up to?"
        className="resize-none rounded-lg bg-black/30 px-3 py-2 text-white"
      />
      <span className="text-xs opacity-60">
        {statusText.length}/{DATA_VALUES.statusTextMaxLength} · Leave empty to clear
      </span>
    </label>
  </>
)

const ProfileAvatarFields = ({
  assets,
  assetState,
  actionAssetId,
  imageUrl,
  presetId,
  saving,
  onAvatarSelect,
  onActionSelect,
  onRemoveAsset,
  onClearActions,
  onUsePreset,
  onPresetChange,
  onError,
}: {
  assets: AssetLibraryService
  assetState: ReturnType<AssetLibraryService['get']>
  actionAssetId: string
  imageUrl: string
  presetId: string
  saving: boolean
  onAvatarSelect(id: string): void
  onActionSelect(id: string): void
  onRemoveAsset(
    id: Parameters<AssetLibraryService['remove']>[0],
    assetId: string,
  ): ReturnType<AssetLibraryService['remove']>
  onClearActions(): void
  onUsePreset(): void
  onPresetChange(id: string): void
  onError(message: string): void
}) => {
  const [uploadKind, setUploadKind] = useState<'avatar' | 'actions'>('avatar')
  const [copied, setCopied] = useState(false)
  return (
    <>
      <label className="flex flex-col gap-1 text-sm">
        Customize
        <select
          value={uploadKind}
          onChange={(event) => setUploadKind(event.target.value as 'avatar' | 'actions')}
          className="rounded-lg bg-slate-800 px-3 py-2"
        >
          <option value="avatar">Outfit / appearance</option>
          <option value="actions">Optional action sheet</option>
        </select>
      </label>
      <AssetLibraryPanel
        library={assetState.library}
        loading={assetState.loading || saving}
        kind={uploadKind}
        onUpload={(file, kind) => assets.upload(file, kind)}
        onRemove={onRemoveAsset}
        onSelect={(id) => (uploadKind === 'actions' ? onActionSelect(id) : onAvatarSelect(id))}
      />
      {assetState.error && (
        <p role="alert" className="text-rose-300">
          {assetState.error}
        </p>
      )}
      <details className="rounded-lg bg-black/20 p-3 text-sm">
        <summary>Action pattern & AI prompt</summary>
        <p className="mt-2">
          Optional: upload a 256 × 320 PNG with 4 columns × 5 rows of 64 × 64 frames. Rows: idle,
          walk, interact, farm, celebrate. Skip it to use built-in movement and effects.
        </p>
        <button
          type="button"
          className="mt-2 rounded-lg bg-white/10 px-3 py-2"
          onClick={onClearActions}
        >
          Use built-in actions
        </button>
        <textarea
          readOnly
          aria-label="Nano Banana prompt"
          value={NANO_BANANA_AVATAR_PROMPT}
          rows={5}
          className="mt-3 w-full rounded-lg bg-black/30 p-2"
        />
        <button
          type="button"
          className="mt-2 rounded-lg bg-sky-400 px-3 py-2 text-slate-950"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(NANO_BANANA_AVATAR_PROMPT)
              setCopied(true)
            } catch {
              onError('Copy is unavailable. Select and copy the prompt above.')
            }
          }}
        >
          {copied ? 'Copied' : 'Copy Nano Banana prompt'}
        </button>
      </details>
      {actionAssetId && resolveAsset(assetState.library, actionAssetId) && (
        <p className="text-xs">Custom actions selected. Save profile to apply.</p>
      )}
      {imageUrl && (
        <div className="flex items-center gap-3">
          <img src={imageUrl} alt="Custom avatar preview" className="h-16 w-16 object-contain" />
          <button type="button" disabled={saving} onClick={onUsePreset}>
            Use preset
          </button>
        </div>
      )}
      <label className="flex flex-col gap-1 text-sm">
        Avatar
        <select
          value={presetId}
          onChange={(event) => onPresetChange(event.target.value)}
          className="rounded-lg bg-slate-800 px-3 py-2 text-white"
        >
          {LOBBY_CONFIG.avatarIds.map((id, index) => (
            <option key={id} value={id}>
              Avatar {index + 1}
            </option>
          ))}
        </select>
      </label>
    </>
  )
}

const ProfileForm = ({
  user,
  session,
  onSaved,
  onCancel,
}: {
  user: User
  session: SessionPort
  onSaved(): void
  onCancel(): void
}) => {
  const [name, setName] = useState(user.displayName)
  const [statusText, setStatusText] = useState(user.statusText ?? '')
  const [presetId, setPresetId] = useState(
    user.avatar.presetId === 'default' ? 'avatar-1' : user.avatar.presetId,
  )
  const [saving, setSaving] = useState(false)
  const [assets] = useState(() => new AssetLibraryService(session.data, user.uid))
  const assetState = useSyncExternalStore(assets.subscribe, assets.get)
  const [assetId, setAssetId] = useState(user.avatar.assetId ?? '')
  const [actionAssetId, setActionAssetId] = useState(user.avatar.actionAssetId ?? '')
  const [legacyImage, setLegacyImage] = useState(
    user.avatar.assetId ? '' : (user.avatar.customImageUrl ?? ''),
  )
  const [avatarChanged, setAvatarChanged] = useState(false)
  const imageUrl = resolveAsset(assetState.library, assetId)?.imageUrl ?? legacyImage
  const [error, setError] = useState<string | null>(null)
  const save = async (event: FormEvent) => {
    event.preventDefault()
    if (!name.trim()) return
    setSaving(true)
    setError(null)
    try {
      await session.data.update(
        { collection: 'members', id: user.uid },
        {
          displayName: name.trim(),
          statusText: statusText.trim(),
          avatar: {
            presetId,
            ...(assetId && resolveAsset(assetState.library, assetId) ? { assetId } : {}),
            ...(actionAssetId && resolveAsset(assetState.library, actionAssetId)
              ? { actionAssetId }
              : {}),
            ...(!assetId && legacyImage ? { customImageUrl: legacyImage } : {}),
          },
          ...(avatarChanged && user.appearanceRef ? { appearanceRef: DELETE_FIELD } : {}),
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
  return (
    <form
      aria-label="Edit profile"
      onSubmit={save}
      className="flex flex-col gap-3 rounded-xl bg-white/5 p-3"
    >
      <ProfileIdentityFields
        name={name}
        statusText={statusText}
        onNameChange={setName}
        onStatusChange={setStatusText}
      />
      <ProfileAvatarFields
        assets={assets}
        assetState={assetState}
        actionAssetId={actionAssetId}
        imageUrl={imageUrl}
        presetId={presetId}
        saving={saving}
        onAvatarSelect={(id) => {
          setAvatarChanged(true)
          setAssetId(id)
          setLegacyImage('')
        }}
        onActionSelect={(id) => {
          setAvatarChanged(true)
          setActionAssetId(id)
        }}
        onRemoveAsset={(id, removedAssetId) => {
          if (removedAssetId === assetId || removedAssetId === actionAssetId) setAvatarChanged(true)
          return assets.remove(id, removedAssetId)
        }}
        onClearActions={() => {
          setActionAssetId('')
          setAvatarChanged(true)
        }}
        onUsePreset={() => {
          setAssetId('')
          setLegacyImage('')
          setAvatarChanged(true)
        }}
        onPresetChange={(id) => {
          setPresetId(id)
          setAvatarChanged(true)
        }}
        onError={setError}
      />
      {error && (
        <p role="alert" className="text-sm text-rose-300">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={saving || assetState.loading || !name.trim()}
          className="rounded-lg bg-sky-400 px-3 py-2 text-sm text-slate-950 disabled:opacity-50"
        >
          {saving ? 'Saving…' : 'Save profile'}
        </button>
        <button
          type="button"
          onClick={onCancel}
          disabled={saving}
          className="rounded-lg bg-white/10 px-3 py-2 text-sm"
        >
          Cancel
        </button>
      </div>
    </form>
  )
}

export { ProfileForm }
