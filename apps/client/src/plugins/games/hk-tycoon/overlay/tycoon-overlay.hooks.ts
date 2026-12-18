import { useCallback, useEffect, useRef, useState } from 'react'
import type { AvatarArt } from '@/kernel/sdk.ts'
import type { HkTycoonCommand } from '../channel.types.ts'
import type { GameState } from '../model/game.dto.ts'
import { readHkLocale, writeHkLocale, type HkTycoonLocale } from '../model/locale.helper.ts'
import type { HkTycoonRuntime } from '../model/sync.dto.ts'

const useHkTycoonState = (runtime: HkTycoonRuntime) => {
  const [state, setState] = useState<GameState | null>(null)
  const [selectedTileId, setSelectedTileId] = useState<number | null>(null)
  const [locale, setLocale] = useState<HkTycoonLocale>(readHkLocale)

  useEffect(() => {
    const offState = runtime.channel.on('state:changed', (next) => setState(next))
    const offTile = runtime.channel.on('tile:selected', ({ tileId }) => setSelectedTileId(tileId))
    runtime.channel.emit('state:request-sync', {})
    return () => {
      offState()
      offTile()
    }
  }, [runtime])

  const dispatch = useCallback(
    (command: HkTycoonCommand) => {
      runtime.channel.emit('cmd:dispatch', command)
    },
    [runtime],
  )

  const selectTile = useCallback(
    (tileId: number | null) => {
      setSelectedTileId(tileId)
      runtime.channel.emit('tile:selected', { tileId })
    },
    [runtime],
  )

  const toggleLocale = useCallback(() => {
    setLocale((prev) => {
      const next: HkTycoonLocale = prev === 'en' ? 'tc' : 'en'
      writeHkLocale(next)
      runtime.channel.emit('locale:changed', { locale: next })
      return next
    })
  }, [runtime])

  return { state, selectedTileId, locale, dispatch, selectTile, toggleLocale }
}

const useEscapeDismiss = (onEscape: () => void): void => {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onEscape()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onEscape])
}

const drawFramedAvatar = (
  canvas: HTMLCanvasElement,
  img: HTMLImageElement,
  art: AvatarArt,
): void => {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  ctx.imageSmoothingEnabled = !art.pixel
  ctx.save()
  if (art.flipX) {
    ctx.translate(canvas.width, 0)
    ctx.scale(-1, 1)
  }
  if (art.frame) {
    const cols = Math.max(1, Math.floor((img.naturalWidth || art.frame.width) / art.frame.width))
    const col = art.frame.index % cols
    const row = Math.floor(art.frame.index / cols)
    ctx.drawImage(
      img,
      col * art.frame.width,
      row * art.frame.height,
      art.frame.width,
      art.frame.height,
      0,
      0,
      canvas.width,
      canvas.height,
    )
  } else {
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
  }
  ctx.restore()
}

const useAvatarCanvas = (art: AvatarArt | null) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !art?.url) return
    let active = true
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      if (active) drawFramedAvatar(canvas, img, art)
    }
    img.src = art.url
    return () => {
      active = false
    }
  }, [art])
  return canvasRef
}

export { useAvatarCanvas, useEscapeDismiss, useHkTycoonState }
