import { X } from 'lucide-react'
import { useState } from 'react'
import { DELETE_FIELD, SERVER_TIME, type LobbyTheme, type SessionPort } from '@/kernel/sdk.ts'
import { CharacterStudioStage } from '@/shared/components/CharacterStudioStage.tsx'
import { CharacterStudioTabs } from '@/shared/components/CharacterStudioTabs.tsx'
import { useCharacterStudio } from '@/shared/components/character-studio.hooks.ts'
import { STUDIO_STYLE } from '@/shared/components/character-studio.styles.ts'
import { stripLegacyAvatarMedia } from '@/shared/lobby/avatar-presets.catalog.ts'
import { attachGalleryDialog } from './appearance-gallery.helper.ts'

const dialogStyle =
  'm-auto max-h-[min(44rem,calc(var(--gather-page-height)-1rem))] w-[min(64rem,calc(100vw-1rem))] max-w-none overflow-y-auto bg-transparent p-2 shadow-none backdrop:bg-black/70'

const CharacterStudioDialog = ({
  session,
  themes,
  onClose,
}: {
  session: SessionPort
  themes: readonly (LobbyTheme | undefined)[]
  onClose(): void
}) => {
  const studio = useCharacterStudio(session.me.avatar.presetId)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  return (
    <dialog
      ref={attachGalleryDialog}
      aria-label="Character studio"
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      className={dialogStyle}
    >
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,21rem)_minmax(0,1fr)]">
        <section className={`flex min-w-0 flex-col gap-3 p-4 ${STUDIO_STYLE.card}`}>
          <header className="flex items-center justify-between gap-2 border-b-2 border-[#e5d9bc] pb-2.5">
            <h2 className="text-base font-extrabold">Your Character</h2>
            <button
              type="button"
              aria-label="Close character studio"
              onClick={onClose}
              className="grid size-8 place-items-center rounded-full border-2 border-[#2a211b] bg-white text-[#2a211b] hover:bg-[#f4ebd4]"
            >
              <X aria-hidden size={15} />
            </button>
          </header>

          <CharacterStudioStage
            presetId={studio.activePresetId}
            displayName={session.me.displayName}
            statusText={session.me.statusText ?? ''}
            facing={studio.facing}
            themes={themes}
            canUndo={studio.canUndo}
            disabled={saving}
            onFacingChange={studio.setFacing}
            onUndo={studio.undo}
            onReset={studio.reset}
            onRandomize={studio.randomize}
          />

          {error && (
            <p
              role="alert"
              className="rounded-xl border-2 border-rose-700 bg-rose-100 px-3 py-2 text-xs font-bold text-rose-900"
            >
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className={STUDIO_STYLE.secondaryBtn}
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => {
                setSaving(true)
                setError('')
                void session.data
                  .update(
                    { collection: 'members', id: session.me.uid },
                    {
                      avatar: stripLegacyAvatarMedia(session.me.avatar, studio.activePresetId),
                      appearanceRef: DELETE_FIELD,
                      updatedAt: SERVER_TIME,
                    },
                  )
                  .then(() => onClose())
                  .catch((cause) =>
                    setError(cause instanceof Error ? cause.message : 'Could not save character.'),
                  )
                  .finally(() => setSaving(false))
              }}
              className={STUDIO_STYLE.primaryBtn}
            >
              {saving ? 'Saving…' : 'Save character'}
            </button>
          </div>
        </section>

        <CharacterStudioTabs
          current={studio.current}
          tab={studio.tab}
          themes={themes}
          disabled={saving}
          onTabChange={studio.setTab}
          onUpdateModular={studio.updateModular}
          onSelectTemplate={studio.selectTemplate}
          onSelectClassic={studio.selectClassic}
        />
      </div>
    </dialog>
  )
}

export { CharacterStudioDialog }
