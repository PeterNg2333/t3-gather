import { RotateCcw, Shuffle, Undo2 } from 'lucide-react'
import { AvatarSprite } from '@/shared/components/AvatarSprite.tsx'
import type { LobbyTheme } from '@/shared/lobby/theme.dto.ts'
import type { Facing } from '@/shared/types.ts'
import { STUDIO_STYLE } from './character-studio.styles.ts'

const STAGE_FACINGS: readonly { readonly id: Facing; readonly label: string }[] = [
  { id: 'down', label: 'Front' },
  { id: 'left', label: 'Left' },
  { id: 'right', label: 'Right' },
  { id: 'up', label: 'Back' },
] as const

interface CharacterStudioStageProps {
  presetId: string
  displayName: string
  statusText: string
  facing: Facing
  themes: readonly (LobbyTheme | undefined)[]
  canUndo: boolean
  disabled?: boolean
  onFacingChange(facing: Facing): void
  onUndo(): void
  onReset(): void
  onRandomize(): void
}

const CharacterStudioStage = ({
  presetId,
  displayName,
  statusText,
  facing,
  themes,
  canUndo,
  disabled = false,
  onFacingChange,
  onUndo,
  onReset,
  onRandomize,
}: CharacterStudioStageProps) => (
  <div className="flex flex-col items-center gap-3">
    <div className="flex w-full flex-wrap items-center justify-center gap-1.5 sm:justify-start">
      <button
        type="button"
        disabled={disabled || !canUndo}
        onClick={onUndo}
        className={`flex items-center gap-1 ${STUDIO_STYLE.pillBtn}`}
      >
        <Undo2 aria-hidden size={13} />
        Undo
      </button>
      <button
        type="button"
        disabled={disabled}
        onClick={onReset}
        className={`flex items-center gap-1 ${STUDIO_STYLE.pillBtn}`}
      >
        <RotateCcw aria-hidden size={13} />
        Reset
      </button>
      <button
        type="button"
        disabled={disabled}
        onClick={onRandomize}
        className={`flex items-center gap-1 ${STUDIO_STYLE.pillBtn}`}
      >
        <Shuffle aria-hidden size={13} />
        Random
      </button>
    </div>

    <div
      aria-label="Character preview"
      className="flex w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-[#e5d9bc] bg-[#fffaf0] px-4 py-4"
    >
      <span className="max-w-full truncate rounded-full border border-[#2a211b]/20 bg-[#2a211b] px-3 py-0.5 text-xs font-bold text-[#fdf7e7]">
        {displayName}
      </span>
      <div className="relative flex h-40 w-36 flex-col items-center justify-end pb-2">
        <span
          aria-hidden
          className="absolute bottom-1 h-7 w-28 rounded-full border-2 border-[#2a211b] bg-[#3f4e75] shadow-[inset_0_-3px_0_#2b3654]"
        />
        <div className="relative z-10 mb-1">
          <AvatarSprite
            presetId={presetId}
            themes={themes}
            facing={facing}
            className="h-36 w-24"
            fallbackLabel={displayName}
          />
        </div>
      </div>
      {statusText && (
        <span className="max-w-full truncate text-xs font-medium text-[#6b5a4c]" title={statusText}>
          {statusText}
        </span>
      )}
      <div
        role="group"
        aria-label="Preview direction"
        className="flex flex-wrap justify-center gap-1.5 pt-1"
      >
        {STAGE_FACINGS.map((option) => (
          <button
            key={option.id}
            type="button"
            aria-pressed={facing === option.id}
            onClick={() => onFacingChange(option.id)}
            className={STUDIO_STYLE.dirBtn}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  </div>
)

export { CharacterStudioStage }
