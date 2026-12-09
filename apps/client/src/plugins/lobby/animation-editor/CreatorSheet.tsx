import { gridCell, type GridSettings } from './sprite-sheet.helper.ts'
import type { AssignedFrame } from './creator-draft.helper.ts'
import type { SourceImage } from './source-image.helper.ts'

const FramePreview = ({
  source,
  grid,
  frame,
  frameNumber,
  mirrored,
  pixelated,
}: {
  source: SourceImage | null
  grid: GridSettings | null
  frame: AssignedFrame | null
  frameNumber: number
  mirrored: boolean
  pixelated: boolean
}) => {
  const crop =
    frame && source && grid ? gridCell(source.width, source.height, grid, frame.cellIndex) : null
  const scale = crop ? Math.min(176 / crop.w, 176 / crop.h) : 1
  return (
    <div className="flex min-h-48 w-full items-center justify-center rounded-xl border border-white/10 bg-[repeating-conic-gradient(#334155_0%_25%,#1e293b_0%_50%)] bg-size-[16px_16px] p-3">
      {crop && source && frame ? (
        <div
          role="img"
          aria-label={`Frame ${frameNumber} from ${source.name}, cell ${frame.cellIndex + 1}${mirrored ? ', mirrored' : ''}`}
          style={{
            width: crop.w * scale,
            height: crop.h * scale,
            backgroundImage: `url("${source.url}")`,
            backgroundSize: `${source.width * scale}px ${source.height * scale}px`,
            backgroundPosition: `${-crop.x * scale}px ${-crop.y * scale}px`,
            imageRendering: pixelated ? 'pixelated' : 'auto',
            transform: mirrored ? 'scaleX(-1)' : undefined,
          }}
        />
      ) : (
        <span className="text-sm">Select a cell below</span>
      )}
    </div>
  )
}

const SheetGrid = ({
  source,
  sourceId,
  grid,
  frames,
  pixelated,
  locked,
  lockReason,
  selectingEight,
  eightStart,
  onCell,
}: {
  source: SourceImage
  sourceId: string
  grid: GridSettings
  frames: readonly AssignedFrame[]
  pixelated: boolean
  locked: boolean
  lockReason: string
  selectingEight: boolean
  eightStart: number
  onCell(index: number): void
}) => (
  <div className="w-full overflow-auto rounded-xl border border-white/10 bg-black/25 p-2 text-center">
    <div className="relative inline-block max-w-full align-top">
      <img
        src={source.url}
        alt="Source sheet with selectable cells"
        draggable={false}
        className="block max-h-72 max-w-full"
        style={{ imageRendering: pixelated ? 'pixelated' : 'auto' }}
      />
      {Array.from({ length: grid.columns * grid.rows }, (_, index) => {
        const cell = gridCell(source.width, source.height, grid, index)
        if (!cell) return null
        const included = frames.some(
          (frame) => frame.sourceId === sourceId && frame.cellIndex === index,
        )
        const queued = selectingEight && index >= eightStart && index < eightStart + 8
        return (
          <button
            key={index}
            type="button"
            disabled={locked}
            aria-label={
              selectingEight
                ? `Start eight-frame import at cell ${index + 1}`
                : `${frames.length >= 4 ? 'Replace current frame with' : 'Add'} cell ${index + 1}${frames.length >= 4 ? '' : ' to timeline'}`
            }
            title={
              locked
                ? lockReason
                : `Cell ${index + 1}${included ? ' · in timeline' : ''}${queued ? ' · eight-frame selection' : ''}`
            }
            onClick={() => onCell(index)}
            className={`absolute border hover:bg-sky-400/25 focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-sky-300 disabled:cursor-not-allowed ${queued ? 'border-amber-300 bg-amber-400/20' : included && !locked ? 'border-sky-300 bg-sky-400/10' : 'border-white/60'}`}
            style={{
              left: `${(cell.x / source.width) * 100}%`,
              top: `${(cell.y / source.height) * 100}%`,
              width: `${(cell.w / source.width) * 100}%`,
              height: `${(cell.h / source.height) * 100}%`,
            }}
          >
            <span className="absolute top-0 left-0 bg-slate-950/70 px-1 text-[10px] text-white">
              {index + 1}
            </span>
          </button>
        )
      })}
    </div>
  </div>
)

export { FramePreview, SheetGrid }
