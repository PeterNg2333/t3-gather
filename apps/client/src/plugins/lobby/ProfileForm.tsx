import { useState, type FormEvent } from 'react'
import { SERVER_TIME, type SessionPort, type User } from '@/kernel/sdk.ts'
import { DATA_VALUES } from '@/shared/constants.ts'
import { LOBBY_CONFIG } from './constants.ts'
import { prepareImageUpload } from '@/shared/assets/upload.helper.ts'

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
  const [presetId, setPresetId] = useState(
    user.avatar.presetId === 'default' ? 'avatar-1' : user.avatar.presetId,
  )
  const [saving, setSaving] = useState(false)
  const [imageUrl, setImageUrl] = useState(user.avatar.customImageUrl ?? '')
  const [uploading, setUploading] = useState(false)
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
          avatar: { presetId, ...(imageUrl ? { customImageUrl: imageUrl } : {}) },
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
      <label className="flex flex-col gap-1 text-sm">
        Display name
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={DATA_VALUES.displayNameMaxLength}
          required
          className="rounded-lg bg-black/30 px-3 py-2 text-white"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Custom avatar (SVG or PNG)
        <input
          type="file"
          accept=".svg,.png,image/svg+xml,image/png"
          disabled={saving || uploading}
          onChange={async (event) => {
            const file = event.target.files?.[0]
            if (!file) return
            setUploading(true)
            setError(null)
            try {
              setImageUrl(await prepareImageUpload(file))
            } catch (error) {
              setError(error instanceof Error ? error.message : String(error))
            } finally {
              setUploading(false)
            }
          }}
        />
        <span className="text-xs opacity-60">Up to 2 MB. Shared with everyone in the office.</span>
      </label>
      {imageUrl && (
        <div className="flex items-center gap-3">
          <img src={imageUrl} alt="Custom avatar preview" className="h-16 w-16 object-contain" />
          <button type="button" disabled={saving || uploading} onClick={() => setImageUrl('')}>
            Use preset
          </button>
        </div>
      )}
      <label className="flex flex-col gap-1 text-sm">
        Avatar
        <select
          value={presetId}
          onChange={(event) => setPresetId(event.target.value)}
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
          disabled={saving || uploading || !name.trim()}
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
