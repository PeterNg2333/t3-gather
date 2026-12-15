import clsx from 'clsx'
import { CloudRain, Coffee, Play, Square, Trees, Users, VolumeX } from 'lucide-react'
import type { GameOverlayProps } from '@/kernel/sdk.ts'
import { OFFICE_LIMITS } from '@/shared/data/office.dto.ts'
import { formatCountdown } from '@/shared/helpers/office.helper.ts'
import type { AmbientMode, TomatoChannel } from '@/plugins/games/tomato-kingdom/channel.types.ts'
import {
  BREAK_PRESET_MINUTES,
  DEFAULT_FOCUS_MINUTES,
  FOCUS_PRESET_MINUTES,
} from '@/plugins/games/tomato-kingdom/constants.ts'
import { useTomatoOverlayState } from './tomato-overlay.hooks.ts'

const AMBIENT_OPTIONS: ReadonlyArray<{
  mode: AmbientMode
  label: string
  Icon: typeof VolumeX
}> = [
  { mode: 'off', label: 'Off', Icon: VolumeX },
  { mode: 'rain', label: 'Rain', Icon: CloudRain },
  { mode: 'forest', label: 'Forest', Icon: Trees },
]

const STATUS_META = {
  focus: { label: 'Focus', pillClass: 'bg-[#c94a38] text-[#fffaf0]' },
  break: { label: 'Break', pillClass: 'bg-[#5c8d5a] text-[#fffaf0]' },
  idle: { label: 'Ready', pillClass: 'bg-[#e6d3a7] text-[#513a25]' },
} as const

const TOP_BAR_PILL =
  'pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-1.5 rounded-xl border border-[#d6c18d] bg-[#fff8e6]/95 px-2.5 py-1.5 text-[#513a25] shadow-md sm:gap-2 sm:px-3'

const TomatoOverlay = ({ runtime }: GameOverlayProps<TomatoChannel>) => {
  const state = useTomatoOverlayState(runtime)
  const statusMeta = STATUS_META[state.status]
  const countdownText =
    state.status === 'idle'
      ? formatCountdown(DEFAULT_FOCUS_MINUTES * 60_000)
      : formatCountdown(state.remainingMs)
  const isActive = state.status !== 'idle'

  return (
    <div
      role="region"
      aria-label="Tomato Kingdom controls"
      className="pointer-events-none absolute inset-0 z-20 flex flex-col justify-between p-2"
    >
      <div className="flex w-full justify-center">
        <div className={TOP_BAR_PILL}>
          <span
            className={clsx(
              'rounded-md px-2 py-0.5 text-[11px] font-bold tracking-wide uppercase',
              statusMeta.pillClass,
            )}
          >
            {statusMeta.label}
          </span>
          <span
            aria-live="off"
            className="font-mono text-base font-extrabold tracking-tight text-[#4a3525] tabular-nums sm:text-lg"
          >
            {countdownText}
          </span>
          <span
            title="Completed tomatoes"
            className="rounded-md bg-[#f5e7c8] px-2 py-0.5 text-xs font-bold text-[#6e4624]"
          >
            🍅 ×{state.completedCount}
          </span>
          <div className="flex flex-wrap items-center gap-1">
            {FOCUS_PRESET_MINUTES.map((minutes) => (
              <button
                key={minutes}
                type="button"
                aria-label={`Start ${minutes}m focus`}
                onClick={() => runtime.channel.emit('tomato:start-focus', { minutes })}
                className="inline-flex items-center gap-1 rounded-lg bg-[#c94a38] px-2 py-1 text-xs font-semibold text-[#fffaf0] transition hover:bg-[#b53d2d] active:scale-95"
              >
                <Play aria-hidden size={11} />
                <span>{minutes}m</span>
              </button>
            ))}
            <button
              type="button"
              aria-label={`Start ${BREAK_PRESET_MINUTES}m break`}
              onClick={() =>
                runtime.channel.emit('tomato:start-break', { minutes: BREAK_PRESET_MINUTES })
              }
              className="inline-flex items-center gap-1 rounded-lg bg-[#5c8d5a] px-2 py-1 text-xs font-semibold text-[#fffaf0] transition hover:bg-[#4c7a4a] active:scale-95"
            >
              <Coffee aria-hidden size={11} />
              <span>{BREAK_PRESET_MINUTES}m</span>
            </button>
            <button
              type="button"
              aria-label="Stop timer"
              disabled={!isActive}
              onClick={() => runtime.channel.emit('tomato:stop', {})}
              className={clsx(
                'inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-semibold transition',
                isActive
                  ? 'border-[#c9b386] bg-[#f3e6c7] text-[#4a3525] hover:bg-[#e8d7b0] active:scale-95'
                  : 'cursor-not-allowed border-transparent bg-[#efe4cc]/60 text-[#9c8469]',
              )}
            >
              <Square aria-hidden size={10} />
              <span>Stop</span>
            </button>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-end justify-between gap-1.5">
        <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 rounded-xl border border-[#d6c18d] bg-[#fff8e6]/95 px-2 py-1 text-[#513a25] shadow-md">
          <div role="group" aria-label="Ambient sound" className="flex items-center gap-0.5">
            {AMBIENT_OPTIONS.map(({ mode, label, Icon }) => {
              const active = state.ambientMode === mode
              return (
                <button
                  key={mode}
                  type="button"
                  aria-pressed={active}
                  onClick={() => runtime.channel.emit('tomato:set-ambient', { mode })}
                  className={clsx(
                    'inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold transition',
                    active ? 'bg-[#d9823b] text-[#fffaf0]' : 'text-[#6b523d] hover:bg-[#efe2c4]',
                  )}
                >
                  <Icon aria-hidden size={12} />
                  <span>{label}</span>
                </button>
              )
            })}
          </div>
          <span className="h-4 w-px bg-[#d6c18d]" aria-hidden />
          <span
            aria-label={`Seated sprinters: ${state.seated.length} of ${OFFICE_LIMITS.pomodoroSeatCount}`}
            className="inline-flex items-center gap-1 rounded-md bg-[#f5e7c8] px-2 py-0.5 text-[11px] font-semibold text-[#513a25]"
          >
            <Users aria-hidden size={12} />
            <span>
              {state.seated.length}/{OFFICE_LIMITS.pomodoroSeatCount}
            </span>
          </span>
          {state.mySeatIndex !== null && (
            <button
              type="button"
              onClick={() => runtime.channel.emit('tomato:leave-seat', {})}
              className="rounded-md border border-[#d6c18d] bg-white px-2 py-0.5 text-[11px] font-medium text-[#513a25] transition hover:bg-[#f5e7c8]"
            >
              Stand up
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

export { TomatoOverlay }
export default TomatoOverlay
