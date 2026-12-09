import { useLayoutEffect, useRef, useState } from 'react'
import { Eye, EyeOff, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react'
import type { SourceImage } from './source-image.helper.ts'

const zoomLevels = [1, 2, 4] as const
const control =
  'inline-flex size-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/5 hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-sky-300 disabled:opacity-35'

const CreatorCutoutPreview = ({
  originalFile,
  processed,
  pixelated,
  busy,
  onRestore,
}: {
  originalFile: File
  processed: SourceImage
  pixelated: boolean
  busy: boolean
  onRestore(): void
}) => {
  const originalImageRef = useRef<HTMLImageElement>(null)
  const [open, setOpen] = useState(true)
  const [split, setSplit] = useState(50)
  const [zoomIndex, setZoomIndex] = useState(0)

  useLayoutEffect(() => {
    const image = originalImageRef.current
    if (!open || !image) return
    const url = URL.createObjectURL(originalFile)
    image.src = url
    return () => {
      image.removeAttribute('src')
      URL.revokeObjectURL(url)
    }
  }, [originalFile, open])

  return (
    <section
      aria-label={`Background removal comparison for ${originalFile.name}`}
      className="w-full rounded-xl border border-white/10 bg-black/25"
    >
      <div className="flex flex-wrap items-center gap-1 p-2">
        <button
          type="button"
          className={control}
          aria-label={open ? 'Hide background comparison' : 'Show background comparison'}
          title={open ? 'Hide background comparison' : 'Show background comparison'}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {open ? <Eye size={16} aria-hidden /> : <EyeOff size={16} aria-hidden />}
        </button>
        <span className="text-xs font-medium">Before / After</span>
        {open && (
          <div className="ml-auto flex gap-1">
            <button
              type="button"
              className={control}
              aria-label="Zoom out comparison"
              title="Zoom out comparison"
              disabled={zoomIndex === 0}
              onClick={() => setZoomIndex(zoomIndex - 1)}
            >
              <ZoomOut size={16} aria-hidden />
            </button>
            <button
              type="button"
              className={control}
              aria-label="Zoom in comparison"
              title="Zoom in comparison"
              disabled={zoomIndex === zoomLevels.length - 1}
              onClick={() => setZoomIndex(zoomIndex + 1)}
            >
              <ZoomIn size={16} aria-hidden />
            </button>
            <button
              type="button"
              className={control}
              aria-label="Restore original image"
              title="Restore original image"
              disabled={busy}
              onClick={onRestore}
            >
              <RotateCcw size={16} aria-hidden />
            </button>
          </div>
        )}
      </div>
      {open && (
        <div className="space-y-2 px-2 pb-2">
          <div className="flex items-center gap-2 text-xs">
            <button
              type="button"
              className="rounded px-1 py-0.5 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-sky-300"
              title="Show the original image"
              onClick={() => setSplit(100)}
            >
              Before
            </button>
            <input
              type="range"
              min={0}
              max={100}
              value={split}
              aria-label="Before and after divider"
              aria-valuetext={`${split}% original, ${100 - split}% background removed`}
              className="min-w-0 flex-1 accent-sky-400"
              onChange={(event) => setSplit(Number(event.target.value))}
            />
            <button
              type="button"
              className="rounded px-1 py-0.5 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-sky-300"
              title="Show the background removed image"
              onClick={() => setSplit(0)}
            >
              After
            </button>
          </div>
          <div className="max-h-72 overflow-auto rounded-lg bg-[repeating-conic-gradient(#334155_0%_25%,#1e293b_0%_50%)] bg-size-[16px_16px]">
            <div
              role="img"
              aria-label="Original image on the left, background removed image on the right"
              className="relative"
              style={{ width: `${zoomLevels[zoomIndex] * 100}%` }}
            >
              <img
                src={processed.url}
                alt=""
                draggable={false}
                className="block h-auto w-full max-w-none"
                style={{
                  clipPath: `inset(0 0 0 ${split}%)`,
                  imageRendering: pixelated ? 'pixelated' : 'auto',
                }}
              />
              <img
                ref={originalImageRef}
                alt=""
                draggable={false}
                className="absolute inset-0 h-full w-full max-w-none"
                style={{
                  clipPath: `inset(0 ${100 - split}% 0 0)`,
                  imageRendering: pixelated ? 'pixelated' : 'auto',
                }}
              />
              <span
                aria-hidden
                className="pointer-events-none absolute inset-y-0 w-px bg-sky-300 shadow-[0_0_4px_#0f172a]"
                style={{ left: `${split}%` }}
              />
            </div>
          </div>
        </div>
      )}
    </section>
  )
}

export { CreatorCutoutPreview }
