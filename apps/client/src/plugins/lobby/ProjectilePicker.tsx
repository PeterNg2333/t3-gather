import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { ProjectileKind } from '@/kernel/sdk.ts'
import { PROJECTILE_KINDS } from '@/shared/constants.ts'
import type { LobbyTheme } from '@/shared/lobby/theme.dto.ts'
import { KEY_CLASS, TILE_CLASS } from './shortcut.constants.ts'

interface ArtProps {
  kind: ProjectileKind
  theme?: LobbyTheme
  fallback?: LobbyTheme
}

const ProjectileIcon = ({ kind, theme, fallback }: ArtProps) => {
  const key = 'projectile-' + kind
  const image = theme?.manifest.assets[key] ?? fallback?.manifest.assets[key]
  return (
    <span aria-hidden className="relative block aspect-square w-full overflow-hidden">
      {image ? (
        <img
          src={image.url}
          alt=""
          draggable={false}
          className="absolute top-0 left-0 h-full max-w-none [image-rendering:pixelated]"
        />
      ) : (
        kind.charAt(0).toUpperCase()
      )}
    </span>
  )
}
const ARROW_CLASS =
  'grid h-12 w-10 place-items-center rounded-lg text-white drop-shadow-md hover:bg-black/25'
const OPTION_CLASS =
  TILE_CLASS +
  ' group size-[clamp(48px,10.4cqw,76px)] motion-safe:transition-transform aria-pressed:scale-105 aria-pressed:border-teal-200 aria-pressed:from-[#0f5b62] aria-pressed:to-[#102736] aria-pressed:shadow-[0_0_24px_#48f4cb66] aria-pressed:outline-3 aria-pressed:outline-offset-2 aria-pressed:outline-[#64ffe3]'

const ProjectilePicker = ({
  kind,
  theme,
  fallback,
  step,
  select,
}: ArtProps & {
  step: (direction: number) => void
  select: (kind: ProjectileKind) => void
}) => (
  <div
    role="group"
    aria-label="Choose projectile"
    className="pointer-events-auto flex items-center gap-[clamp(9px,2cqw,15px)]"
  >
    <button type="button" aria-label="Previous" className={ARROW_CLASS} onClick={() => step(-1)}>
      <ChevronLeft size={30} strokeWidth={3} />
    </button>
    {PROJECTILE_KINDS.map((item, index) => (
      <button
        key={item}
        type="button"
        className={OPTION_CLASS}
        aria-pressed={kind === item}
        aria-label={`${index + 1} ${item}`}
        title={item}
        onClick={() => select(item)}
      >
        <span className="w-[65%]">
          <ProjectileIcon kind={item} theme={theme} fallback={fallback} />
        </span>
        <kbd className={KEY_CLASS}>{index + 1}</kbd>
      </button>
    ))}
    <button type="button" aria-label="Next" className={ARROW_CLASS} onClick={() => step(1)}>
      <ChevronRight size={30} strokeWidth={3} />
    </button>
  </div>
)

export { ProjectileIcon, ProjectilePicker }
