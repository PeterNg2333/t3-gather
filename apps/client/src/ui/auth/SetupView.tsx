import { LogOut, Sparkles } from 'lucide-react'
import { useMemo } from 'react'
import type { SessionPort } from '@/kernel/sdk.ts'
import { CharacterStudioStage } from '@/shared/components/CharacterStudioStage.tsx'
import { CharacterStudioTabs } from '@/shared/components/CharacterStudioTabs.tsx'
import { STUDIO_STYLE } from '@/shared/components/character-studio.styles.ts'
import { DATA_VALUES } from '@/shared/constants.ts'
import { useHostState, useShell } from '@/ui/shell.hooks.ts'
import { useSetupDraft } from './setup-view.hooks.ts'

const SetupView = ({ session }: { session: SessionPort }) => {
  const { auth } = useShell()
  const skinId = useHostState((state) => state.skinId)
  const skins = useHostState((state) => state.skins)
  const themes = useMemo(() => [skins[skinId]?.lobby, skins.default?.lobby], [skinId, skins])
  const draft = useSetupDraft(session)
  const { studio } = draft

  return (
    <main className="relative flex h-full min-h-0 justify-center overflow-y-auto p-3 sm:p-5">
      <div aria-hidden className={STUDIO_STYLE.backdrop} />
      <form
        aria-label="Initial profile setup"
        onSubmit={draft.handleSubmit}
        className="relative my-auto grid w-[min(68rem,100%)] grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]"
      >
        <section
          aria-labelledby="setup-title"
          className={`flex min-w-0 flex-col gap-3 p-4 sm:p-5 ${STUDIO_STYLE.card}`}
        >
          <header className="flex items-center justify-between gap-2 border-b-2 border-[#e5d9bc] pb-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="grid size-9 shrink-0 place-items-center rounded-xl border-2 border-[#2a211b] bg-[#f6be42] text-[#2a211b]">
                <Sparkles aria-hidden size={18} />
              </span>
              <div className="min-w-0">
                <h1 id="setup-title" className="text-base font-extrabold tracking-tight sm:text-lg">
                  Welcome to T3 Gather
                </h1>
                <p className="text-[11px] font-medium text-[#6b5a4c]">
                  Design your character before entering
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={draft.saving}
              onClick={() => void auth.signOut()}
              className={`flex shrink-0 items-center gap-1 ${STUDIO_STYLE.pillBtn}`}
            >
              <LogOut aria-hidden size={12} />
              Sign out
            </button>
          </header>

          <CharacterStudioStage
            presetId={studio.activePresetId}
            displayName={draft.trimmedName || session.me.displayName || 'You'}
            statusText={draft.previewStatus}
            facing={studio.facing}
            themes={themes}
            canUndo={studio.canUndo}
            disabled={draft.saving}
            onFacingChange={studio.setFacing}
            onUndo={studio.undo}
            onReset={studio.reset}
            onRandomize={studio.randomize}
          />

          <label className="flex flex-col gap-1 text-xs font-extrabold text-[#4a3c32]">
            Display name
            <input
              value={draft.name}
              onChange={(event) => draft.setName(event.target.value)}
              maxLength={DATA_VALUES.displayNameMaxLength}
              required
              className={STUDIO_STYLE.input}
            />
          </label>

          <label className="flex flex-col gap-1 text-xs font-extrabold text-[#4a3c32]">
            Personal status (optional)
            <input
              aria-label="Personal status (optional)"
              value={draft.statusText}
              onChange={(event) => draft.setStatusText(event.target.value)}
              maxLength={DATA_VALUES.statusTextMaxLength}
              placeholder="What are you up to?"
              className={STUDIO_STYLE.input}
            />
            <span className="text-[11px] font-semibold text-[#7a6859]">
              {draft.statusText.length}/{DATA_VALUES.statusTextMaxLength}
            </span>
          </label>

          {draft.error && (
            <p
              role="alert"
              className="rounded-xl border-2 border-rose-700 bg-rose-100 px-3 py-2 text-xs font-bold text-rose-900"
            >
              {draft.error}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={draft.saving}
              onClick={draft.handleSkip}
              className={STUDIO_STYLE.secondaryBtn}
            >
              Skip for now
            </button>
            <button
              type="submit"
              disabled={draft.saving || !draft.trimmedName}
              className={STUDIO_STYLE.primaryBtn}
            >
              {draft.saving ? 'Saving…' : 'Enter office'}
            </button>
          </div>
        </section>

        <CharacterStudioTabs
          current={studio.current}
          tab={studio.tab}
          themes={themes}
          disabled={draft.saving}
          onTabChange={studio.setTab}
          onUpdateModular={studio.updateModular}
          onSelectTemplate={studio.selectTemplate}
          onSelectClassic={studio.selectClassic}
        />
      </form>
    </main>
  )
}

export { SetupView }
