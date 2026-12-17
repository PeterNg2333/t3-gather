import { useState } from 'react'
import type { ModularAvatarConfig } from '@/shared/lobby/modular-avatar.catalog.ts'
import type { Facing } from '@/shared/types.ts'
import {
  applyStudioClassic,
  applyStudioPatch,
  applyStudioRandom,
  applyStudioTemplate,
  initialStudioSnapshot,
  studioPresetId,
  type StudioSnapshot,
  type StudioTab,
} from './character-studio.helper.ts'

const useCharacterStudio = (initialPresetId: string) => {
  const [origin] = useState(() => initialStudioSnapshot(initialPresetId))
  const [current, setCurrent] = useState<StudioSnapshot>(() =>
    initialStudioSnapshot(initialPresetId),
  )
  const [history, setHistory] = useState<StudioSnapshot[]>([])
  const [tab, setTab] = useState<StudioTab>('hair')
  const [facing, setFacing] = useState<Facing>('down')
  const [seedCounter, setSeedCounter] = useState(1)

  const commit = (next: StudioSnapshot) => {
    setHistory((prev) => [...prev.slice(-19), current])
    setCurrent(next)
  }

  return {
    current,
    tab,
    setTab,
    facing,
    setFacing,
    canUndo: history.length > 0,
    activePresetId: studioPresetId(current),
    updateModular: (patch: Partial<ModularAvatarConfig>) =>
      commit(applyStudioPatch(current, patch)),
    selectTemplate: (config: ModularAvatarConfig) => commit(applyStudioTemplate(current, config)),
    selectClassic: (classicId: string) => commit(applyStudioClassic(classicId)),
    undo: () => {
      if (history.length === 0) return
      const previous = history[history.length - 1]
      setHistory((prev) => prev.slice(0, -1))
      setCurrent(previous)
    },
    reset: () => commit(origin),
    randomize: () => {
      const nextSeed = Date.now() + seedCounter * 9973
      setSeedCounter((count) => count + 1)
      commit(applyStudioRandom(current, nextSeed))
    },
  }
}

export { useCharacterStudio }
export type { StudioSnapshot, StudioTab }
