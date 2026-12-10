import { LoaderCircle } from 'lucide-react'
import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import type {
  ActiveGameSession,
  AnyGamePlugin,
  GameRuntimeContext,
  NoChannel,
} from '@/kernel/sdk.ts'
import { useShell } from '@/ui/shell.hooks.ts'
import {
  mountGameScene,
  prepareGameSurface,
  type ScenePhase,
  type SurfaceScene,
} from './game-surface.helper.ts'

const GameNotice = ({ text, busy = false }: { text: string; busy?: boolean }) => (
  <div
    role={busy ? 'status' : 'alert'}
    className="absolute inset-0 z-10 grid place-items-center bg-[#0f1222]/85 p-6 text-center text-sm text-white/80"
  >
    <span className="flex items-center gap-2">
      {busy && <LoaderCircle aria-hidden size={18} className="animate-spin" />}
      {text}
    </span>
  </div>
)

const SceneSurface = ({ game, runtime }: { game: SurfaceScene; runtime: GameRuntimeContext }) => {
  const containerRef = useRef<HTMLDivElement>(null)
  const [phase, setPhase] = useState<ScenePhase>({ status: 'loading' })
  const Overlay = game.overlay

  useEffect(() => {
    const container = containerRef.current
    if (!container) {
      return
    }
    return mountGameScene(game, container, runtime, setPhase)
  }, [game, runtime])

  return (
    <>
      <div ref={containerRef} className="absolute inset-0" />
      {phase.status === 'loading' && <GameNotice busy text={`Loading ${game.name}…`} />}
      {phase.status === 'error' && <GameNotice text={`${game.name} failed: ${phase.message}`} />}
      {phase.status === 'ready' && Overlay && (
        <Suspense fallback={null}>
          <Overlay runtime={runtime} />
        </Suspense>
      )}
    </>
  )
}

const GameSurface = ({ game, active }: { game: AnyGamePlugin; active: ActiveGameSession }) => {
  const { kernel } = useShell()
  const prepared = useMemo(() => {
    try {
      return { game: prepareGameSurface(game) }
    } catch (error) {
      return { error: error instanceof Error ? error.message : String(error) }
    }
  }, [game])
  const runtime = useMemo(
    () => (prepared.game ? kernel.games.create<NoChannel>(active) : null),
    [kernel, active, prepared],
  )
  const surface = prepared.game

  return (
    <div className="relative min-h-0 flex-1 overflow-hidden">
      {prepared.error && <GameNotice text={`${game.name} failed: ${prepared.error}`} />}
      {surface && !runtime && <GameNotice text="Your session ended. Sign in again to play." />}
      {runtime && surface?.layout === 'scene' && <SceneSurface game={surface} runtime={runtime} />}
      {runtime && surface?.layout === 'panel' && (
        <Suspense fallback={<GameNotice busy text={`Loading ${game.name}…`} />}>
          <surface.View {...runtime} />
        </Suspense>
      )}
    </div>
  )
}

export { GameNotice, GameSurface }
