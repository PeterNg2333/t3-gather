import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react'
import { timelineFrameStart } from './sprite-sheet.helper.ts'
import type { PlayedFrame } from './creator-draft.helper.ts'

const iconButton =
  'inline-flex size-9 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/5 hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-sky-300 disabled:opacity-35'

const CreatorTimeline = ({
  frames,
  sourceNames,
  activeFrame,
  playheadMs,
  duration,
  playing,
  onPlay,
  onSeek,
}: {
  frames: readonly PlayedFrame[]
  sourceNames: Readonly<Record<string, string>>
  activeFrame: number
  playheadMs: number
  duration: number
  playing: boolean
  onPlay(playing: boolean): void
  onSeek(timeMs: number): void
}) => (
  <section
    aria-label="Timeline"
    className="w-full space-y-2 rounded-xl border border-white/10 bg-white/5 p-2"
  >
    <div className="flex items-center gap-1">
      <button
        type="button"
        className={iconButton}
        disabled={!frames.length}
        aria-label={playing ? 'Pause preview' : 'Play preview'}
        title={playing ? 'Pause' : 'Play'}
        onClick={() => onPlay(!playing)}
      >
        {playing ? <Pause size={17} aria-hidden /> : <Play size={17} aria-hidden />}
      </button>
      <button
        type="button"
        className={iconButton}
        disabled={!frames.length}
        aria-label="Previous frame"
        title="Previous frame"
        onClick={() =>
          onSeek(timelineFrameStart(frames, (activeFrame - 1 + frames.length) % frames.length))
        }
      >
        <ChevronLeft size={18} aria-hidden />
      </button>
      <button
        type="button"
        className={iconButton}
        disabled={!frames.length}
        aria-label="Next frame"
        title="Next frame"
        onClick={() => onSeek(timelineFrameStart(frames, (activeFrame + 1) % frames.length))}
      >
        <ChevronRight size={18} aria-hidden />
      </button>
      <output aria-label="Current frame and time" className="ml-1 text-xs tabular-nums">
        {frames.length
          ? `${activeFrame + 1}/${frames.length} · ${playheadMs}/${duration} ms`
          : '0/0'}
      </output>
    </div>
    <input
      type="range"
      aria-label="Timeline playhead"
      min={0}
      max={Math.max(0, duration - 1)}
      value={Math.min(playheadMs, Math.max(0, duration - 1))}
      disabled={!frames.length}
      onChange={(event) => onSeek(Number(event.target.value))}
      className="w-full accent-sky-400"
    />
    <div className="flex gap-1 overflow-x-auto pb-1">
      {frames.map((frame, index) => (
        <button
          key={index}
          type="button"
          aria-label={`Select ${frame.layer} frame ${index + 1}, ${sourceNames[frame.sourceId] ?? 'source'}, cell ${frame.cellIndex + 1}`}
          title={`${frame.layer} · ${sourceNames[frame.sourceId] ?? 'Source'} · cell ${frame.cellIndex + 1} · ${frame.durationMs} ms`}
          aria-current={index === activeFrame ? 'true' : undefined}
          className={`min-w-14 rounded-lg border p-2 text-xs ${index === activeFrame ? 'border-sky-300 bg-sky-400/20' : 'border-white/15 bg-black/20'}`}
          onClick={() => onSeek(timelineFrameStart(frames, index))}
        >
          {frame.layer === 'base' ? 'B' : 'E'}
          {frame.baseIndex + 1} · {frame.cellIndex + 1}
        </button>
      ))}
    </div>
  </section>
)

export { CreatorTimeline }
