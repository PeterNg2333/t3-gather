import { useEffect, useEffectEvent, useRef, useState, type RefObject } from 'react'
import type { ProjectileKind } from '@/kernel/sdk.ts'
import { PROJECTILE_KINDS } from '@/shared/constants.ts'
import { browserStorage } from './cache/browser-storage.helper.ts'
import type { LobbyService } from './lobby.service.ts'
import { SHORTCUTS } from './shortcut.constants.ts'
import { isEditing, nextProjectile, wheelDirection } from './shortcut.helper.ts'

type Panel = 'shortcuts' | 'effects' | 'settings' | 'preview'

const useWheelPreference = () => {
  const [wheel, setWheel] = useState(() => browserStorage.getItem(SHORTCUTS.wheelKey) !== 'false')
  const [temporary, setTemporary] = useState(false)
  const changeWheel = (value: boolean) => {
    setWheel(value)
    browserStorage.setItem(SHORTCUTS.wheelKey, String(value))
    setTemporary(browserStorage.getItem(SHORTCUTS.wheelKey) !== String(value))
  }
  return { wheel, temporary, changeWheel }
}

const useShortcuts = (
  lobby: LobbyService,
  stage: RefObject<HTMLDivElement | null>,
  controls: RefObject<HTMLDivElement | null>,
  selected: ProjectileKind | null,
  blocked: boolean,
) => {
  const [panel, setPanel] = useState<Panel | null>(null)
  const { wheel, temporary, changeWheel } = useWheelPreference()
  const [lastPick, setLastPick] = useState(selected)
  const lastWheel = useRef(-Infinity)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  if (selected && lastPick !== selected) setLastPick(selected)
  if (blocked && panel) setPanel(null)

  const toggle = (next: Panel) => setPanel(panel === next ? null : next)
  const close = (restore = true) => {
    if (restore && panel && panel !== 'preview')
      controls.current?.querySelector<HTMLButtonElement>('button[aria-expanded="true"]')?.focus()
    setPanel(null)
  }
  const step = (direction: number) => {
    lobby.selectProjectile(nextProjectile(lobby.get().projectile ?? lastPick, direction))
    if (panel === 'shortcuts') return
    setPanel('preview')
    clearTimeout(timer.current)
    timer.current = setTimeout(
      () => setPanel((open) => (open === 'preview' ? null : open)),
      SHORTCUTS.previewMs,
    )
  }
  const onWheel = useEffectEvent((event: WheelEvent) => {
    if (blocked || !wheel || panel === 'effects' || panel === 'settings') return
    if (event.defaultPrevented || isEditing(document.activeElement)) return
    if (event.target instanceof Element && event.target.closest('dialog')) return
    const direction = wheelDirection(event)
    if (!direction) return
    event.preventDefault()
    const now = performance.now()
    if (now - lastWheel.current < SHORTCUTS.wheelInterval) return
    lastWheel.current = now
    step(direction)
  })
  useEffect(() => {
    const element = stage.current
    if (!element) return
    element.addEventListener('wheel', onWheel, { passive: false, capture: true })
    return () => {
      element.removeEventListener('wheel', onWheel, true)
      clearTimeout(timer.current)
    }
  }, [stage])

  usePanelInput(panel, controls, step, close)
  return {
    panel,
    toggle,
    close,
    wheel,
    temporary,
    changeWheel,
    step,
    chosen: selected ?? lastPick ?? PROJECTILE_KINDS[0],
  }
}

const usePanelInput = (
  panel: Panel | null,
  controls: RefObject<HTMLDivElement | null>,
  step: (direction: number) => void,
  close: (restore?: boolean) => void,
) => {
  const dismiss = useEffectEvent(() => close(false))
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (
      event.defaultPrevented ||
      event.isComposing ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey
    )
      return
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      close()
      return
    }
    if (isEditing(document.activeElement)) return
    if (/^[1-7]$/.test(event.key)) close(false)
    if (panel !== 'shortcuts' && panel !== 'preview') return
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault()
      event.stopPropagation()
      step(event.key === 'ArrowLeft' ? -1 : 1)
    }
  })
  useEffect(() => {
    if (!panel) return
    const outside = (event: Event) => {
      if (event.target instanceof Node && !controls.current?.contains(event.target)) dismiss()
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('focusin', outside)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('focusin', outside)
    }
  }, [panel, controls])
}
export { useShortcuts }
