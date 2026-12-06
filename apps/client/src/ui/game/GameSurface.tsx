import { LoaderCircle } from 'lucide-react'
import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import type {
  ActiveGameSession,
  AnyGamePlugin,
  Dispose,
  GameRuntimeContext,
  NoChannel,
} from '@/kernel/sdk.ts'
import { useShell } from '@/ui/shell.hooks.ts'
import type { SceneGame } from '@/ui/types.ts'

type ScenePhase = { status: 'loading' | 'ready' } | { status: 'error'; message: string }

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

const SceneSurface = ({ game, runtime }: { game: SceneGame; runtime: GameRuntimeContext }) => {
  const containerRef = useRef<HTMLDivElement>(null)
  const [phase, setPhase] = useState<ScenePhase>({ status: 'loading' })
  const Overlay = game.overlay

  useEffect(() => {
    const container = containerRef.current
    if (!container) {
      return
    }
    let cancelled = false
    let unmount: Dispose | null = null
    game
      .load()
      .then((module) => {
        if (!cancelled) {
          unmount = module.mount(container, runtime)
          setPhase({ status: 'ready' })
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setPhase({
            status: 'error',
            message: error instanceof Error ? error.message : String(error),
          })
        }
      })
    return () => {
      cancelled = true
      unmount?.()
    }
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
  const runtime = useMemo(() => kernel.games.create<NoChannel>(active), [kernel, active])

  return (
    <div className="relative min-h-0 flex-1 overflow-hidden">
      {!runtime && <GameNotice text="Your session ended. Sign in again to play." />}
      {runtime && game.layout === 'scene' && <SceneSurface game={game} runtime={runtime} />}
      {runtime && game.layout === 'panel' && (
        <Suspense fallback={<GameNotice busy text={`Loading ${game.name}…`} />}>
          <game.View {...runtime} />
        </Suspense>
      )}
    </div>
  )
}

export { GameNotice, GameSurface }
