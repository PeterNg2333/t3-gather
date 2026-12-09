import type { SessionPort, User } from '@/kernel/sdk.ts'
import { DATA_VALUES } from '@/shared/constants.ts'
import { LOBBY_CONFIG } from './constants.ts'
import { ActionPatternHelp, ArtworkPicker, ArtworkPreview } from './ProfileArtwork.tsx'
import { ProfileAppearanceUpload } from './ProfileAppearanceUpload.tsx'
import { useProfileDraft } from './profile.hooks.ts'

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
  const draft = useProfileDraft(user, session, onSaved)
  const { saving, statusText, imageUrl, mountUrl, error } = draft
  return (
    <form
      aria-label="Edit profile"
      onSubmit={draft.save}
      className="flex flex-col gap-3 rounded-xl bg-white/5 p-3"
    >
      <label className="flex flex-col gap-1 text-sm">
        Display name
        <input
          value={draft.name}
          onChange={(event) => draft.setName(event.target.value)}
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
          onChange={(event) => draft.setStatusText(event.target.value)}
          maxLength={DATA_VALUES.statusTextMaxLength}
          rows={2}
          placeholder="What are you up to?"
          className="resize-none rounded-lg bg-black/30 px-3 py-2 text-white"
        />
        <span className="text-xs opacity-60">
          {statusText.length}/{DATA_VALUES.statusTextMaxLength} · Leave empty to clear
        </span>
      </label>
      <ProfileAppearanceUpload session={session} />
      <ArtworkPicker
        kind={draft.artKind}
        onKind={draft.setArtKind}
        assets={draft.assets}
        state={draft.assetState}
        busy={saving}
        onSelect={draft.select}
      />
      <ActionPatternHelp
        onUseBuiltIn={() => draft.setActionAssetId('')}
        onCopyFailed={draft.setError}
      />
      {draft.hasActions && (
        <p className="text-xs">Custom actions selected. Save profile to apply.</p>
      )}
      {mountUrl && (
        <ArtworkPreview
          url={mountUrl}
          alt="Custom mount preview"
          label="Use default horse"
          disabled={saving}
          onClear={() => draft.setMountAssetId('')}
        />
      )}
      {imageUrl && (
        <ArtworkPreview
          url={imageUrl}
          alt="Custom avatar preview"
          label="Use preset"
          disabled={saving}
          onClear={draft.clearImage}
        />
      )}
      <label className="flex flex-col gap-1 text-sm">
        Avatar
        <select
          value={draft.presetId}
          onChange={(event) => draft.choosePreset(event.target.value)}
          className="rounded-lg bg-slate-800 px-3 py-2 text-white"
        >
          {LOBBY_CONFIG.avatarIds.map((id, index) => (
            <option key={id} value={id}>
              Avatar {index + 1}
            </option>
          ))}
        </select>
      </label>
      {error && (
        <p role="alert" className="text-sm text-rose-300">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={saving || draft.assetState.loading || !draft.name.trim()}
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
