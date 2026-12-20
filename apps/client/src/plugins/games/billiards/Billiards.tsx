import type { GameRuntimeContext } from '@/kernel/sdk.ts'
import type { GameState } from './model/rules.reducer.ts'
import { useBilliards } from './view/billiards.hooks.ts'
import { Scoreboard } from './view/Scoreboard.tsx'
import { ShotControls } from './view/ShotControls.tsx'
import { VIEW_TEXT } from './view/view-text.catalog.ts'
import './billiards.css'

const hintFor = (game: GameState, busy: boolean): string | null => {
  if (busy) return VIEW_TEXT.rolling
  if (game.phase === 'placing') return VIEW_TEXT.placeHint
  if (game.phase === 'aiming') return VIEW_TEXT.aimHint
  return null
}

const Billiards = (runtime: GameRuntimeContext) => {
  const { game, settings, shoot, restart, pointer, canvasRef, busy } = useBilliards(
    runtime.me.displayName || 'Player 1',
  )
  return (
    <section className="billiards" aria-label={VIEW_TEXT.title}>
      <Scoreboard game={game} onRestart={restart} />
      <div className="billiards-body">
        <canvas
          ref={canvasRef}
          className="billiards-table"
          aria-label="Pool table"
          onPointerDown={pointer.onPointerDown}
          onPointerMove={pointer.onPointerMove}
          onPointerUp={pointer.onPointerUp}
        />
        <ShotControls
          power={settings.power}
          spin={settings.spin}
          assist={settings.assist}
          canShoot={game.phase === 'aiming' && !busy}
          hint={hintFor(game, busy)}
          onPower={settings.setPower}
          onSpin={settings.setSpin}
          onAssist={settings.setAssist}
          onNudge={settings.nudgeAim}
          onShoot={shoot}
        />
      </div>
    </section>
  )
}

export default Billiards
