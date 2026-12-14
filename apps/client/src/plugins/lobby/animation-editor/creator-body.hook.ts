import { useEffect, useState } from 'react'
import { APPEARANCE_ACTIONS, APPEARANCE_FACINGS } from '@/shared/assets/appearance-package.dto.ts'
import {
  measureBody,
  type AppearanceBody,
  type BodyFrame,
} from '@/shared/assets/appearance-size.helper.ts'
import { sourceCell } from './creator-atlas.helper.ts'
import { directClip } from './creator-draft.helper.ts'
import type { LiveDraft } from './creator-draft.hook.ts'

type DraftArtwork = Pick<LiveDraft, 'clips' | 'sources'>

const draftFrames = (
  { clips, sources }: DraftArtwork,
  images: ReadonlyMap<string, CanvasImageSource>,
): BodyFrame[] =>
  APPEARANCE_ACTIONS.flatMap((action) =>
    APPEARANCE_FACINGS.flatMap((facing) => {
      const clip = directClip(clips, action, facing)
      return [...(clip?.frames ?? []), ...(clip?.extra ?? [])].flatMap((frame) => {
        const crop = sourceCell(sources, frame.sourceId, frame.cellIndex)?.rect
        const image = images.get(frame.sourceId)
        return crop && image ? [{ image, crop, lift: 0, standing: action === 'idle' }] : []
      })
    }),
  )

const measureDraft = async (artwork: DraftArtwork): Promise<AppearanceBody | null> => {
  const bitmaps = new Map<string, ImageBitmap>()
  try {
    for (const { id, file } of artwork.sources) bitmaps.set(id, await createImageBitmap(file))
    return measureBody(draftFrames(artwork, bitmaps))
  } finally {
    for (const bitmap of bitmaps.values()) bitmap.close()
  }
}

const useDraftBody = ({ clips, sources }: LiveDraft): AppearanceBody | null => {
  const [body, setBody] = useState<AppearanceBody | null>(null)
  useEffect(() => {
    let active = true
    void measureDraft({ clips, sources })
      .catch(() => null)
      .then((measured) => {
        if (active) setBody(measured)
      })
    return () => {
      active = false
    }
  }, [clips, sources])
  return body
}

export { draftFrames, useDraftBody }
