import { useState, type FormEvent } from 'react'
import { SERVER_TIME, type SessionPort } from '@/kernel/sdk.ts'
import { useCharacterStudio } from '@/shared/components/character-studio.hooks.ts'
import {
  DEFAULT_AVATAR_PRESET_ID,
  stripLegacyAvatarMedia,
} from '@/shared/lobby/avatar-presets.catalog.ts'

const useSetupDraft = (session: SessionPort) => {
  const studio = useCharacterStudio(session.me.avatar.presetId)
  const [name, setName] = useState(session.me.displayName)
  const [statusText, setStatusText] = useState(session.me.statusText ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const trimmedName = name.trim()
  const previewStatus = statusText.trim()

  const persistProfile = async (nextName: string, nextStatus: string, nextPresetId: string) => {
    setSaving(true)
    setError(null)
    try {
      await session.data.update(
        { collection: 'members', id: session.me.uid },
        {
          displayName: nextName,
          statusText: nextStatus,
          avatar: stripLegacyAvatarMedia(session.me.avatar, nextPresetId),
          updatedAt: SERVER_TIME,
        },
      )
      session.completeSetup?.()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    } finally {
      setSaving(false)
    }
  }

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    if (!trimmedName || saving) return
    void persistProfile(trimmedName, previewStatus, studio.activePresetId)
  }

  const handleSkip = () => {
    if (saving) return
    const fallbackName = session.me.displayName.trim() || 'Teammate'
    void persistProfile(fallbackName, session.me.statusText ?? '', DEFAULT_AVATAR_PRESET_ID)
  }

  return {
    studio,
    name,
    setName,
    statusText,
    setStatusText,
    saving,
    error,
    trimmedName,
    previewStatus,
    handleSubmit,
    handleSkip,
  }
}

export { useSetupDraft }
