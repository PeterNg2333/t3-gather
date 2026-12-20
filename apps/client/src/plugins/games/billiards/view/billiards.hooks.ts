import {
  useCallback,
  useDeferredValue,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
} from 'react'
import type {
  AssistLevel,
  PathPoint,
  Shot,
} from '@/plugins/games/billiards/model/billiards.types.ts'
import { CUE, CUE_BALL_ID } from '@/plugins/games/billiards/model/constants.ts'
import { readOutcome } from '@/plugins/games/billiards/model/outcome.helper.ts'
import { predictShot } from '@/plugins/games/billiards/model/prediction.helper.ts'
import { canPlaceCueBall } from '@/plugins/games/billiards/model/rack.helper.ts'
import {
  applyShot,
  newGame,
  placeCue,
  type GameMode,
  type GameState,
} from '@/plugins/games/billiards/model/rules.reducer.ts'
import { simulateShot } from '@/plugins/games/billiards/model/simulate.helper.ts'
import { CANVAS, FINE_AIM_RADIANS, POWER } from './render.constants.ts'
import { toMeters } from './table-art.helper.ts'
import { startTableRenderer, type Playback, type SceneSnapshot } from './table-renderer.helper.ts'

interface Spin {
  side: number
  vertical: number
}

const SECOND_PLAYER = 'Player 2'

const speedOf = (percent: number): number => CUE.maxSpeed * (percent / 100) ** POWER.exponent

const toShot = (aim: PathPoint, percent: number, spin: Spin): Shot => ({
  dirX: aim.x,
  dirY: aim.y,
  speed: speedOf(percent),
  side: spin.side,
  vertical: spin.vertical,
})

const rotateAim = (aim: PathPoint, radians: number): PathPoint => ({
  x: aim.x * Math.cos(radians) - aim.y * Math.sin(radians),
  y: aim.x * Math.sin(radians) + aim.y * Math.cos(radians),
})

const pointerOnTable = (event: PointerEvent<HTMLCanvasElement>): PathPoint => {
  const rect = event.currentTarget.getBoundingClientRect()
  const scale = Math.min(rect.width / CANVAS.width, rect.height / CANVAS.height)
  const offsetX = (rect.width - CANVAS.width * scale) / 2
  const offsetY = (rect.height - CANVAS.height * scale) / 2
  const px = (event.clientX - rect.left - offsetX) / scale
  const py = (event.clientY - rect.top - offsetY) / scale
  return toMeters(px, py)
}

const aimToward = (game: GameState, point: PathPoint): PathPoint | null => {
  const cue = game.balls.find((ball) => ball.id === CUE_BALL_ID)
  if (!cue || cue.pocketed) return null
  const dx = point.x - cue.x
  const dy = point.y - cue.y
  const length = Math.hypot(dx, dy)
  return length > 1e-3 ? { x: dx / length, y: dy / length } : null
}

const useShotSettings = () => {
  const [aim, setAim] = useState<PathPoint>({ x: 1, y: 0 })
  const [power, setPower] = useState<number>(POWER.defaultPercent)
  const [spin, setSpin] = useState<Spin>({ side: 0, vertical: 0 })
  const [assist, setAssist] = useState<AssistLevel>(1)
  const nudgeAim = useCallback((steps: number) => {
    setAim((current) => rotateAim(current, steps * FINE_AIM_RADIANS))
  }, [])
  return { aim, setAim, power, setPower, spin, setSpin, assist, setAssist, nudgeAim }
}

const useBilliards = (playerName: string) => {
  const [game, setGame] = useState<GameState>(() =>
    newGame('practice', [playerName, SECOND_PLAYER]),
  )
  const [playback, setPlayback] = useState<Playback | null>(null)
  const [placement, setPlacement] = useState<(PathPoint & { ok: boolean }) | null>(null)
  const settings = useShotSettings()
  const shot = useMemo(
    () => toShot(settings.aim, settings.power, settings.spin),
    [settings.aim, settings.power, settings.spin],
  )
  const deferredShot = useDeferredValue(shot)
  const aiming = game.phase === 'aiming' && !playback
  const prediction = useMemo(
    () => (aiming ? predictShot(game.balls, deferredShot, settings.assist) : null),
    [aiming, game.balls, deferredShot, settings.assist],
  )

  const shoot = useCallback(() => {
    if (!aiming) return
    setPlayback({ result: simulateShot(game.balls, shot), startedAt: performance.now() })
  }, [aiming, game.balls, shot])

  const finishPlayback = useCallback((done: Playback) => {
    setPlayback((current) => (current === done ? null : current))
    setGame((current) => applyShot(current, done.result.final, readOutcome(done.result.events)))
  }, [])

  const restart = useCallback(
    (mode: GameMode) => {
      setPlayback(null)
      setPlacement(null)
      setGame(newGame(mode, [playerName, SECOND_PLAYER]))
    },
    [playerName],
  )

  const pointer = useTablePointer(game, setGame, settings.setAim, setPlacement, aiming)
  const snapshot: SceneSnapshot = {
    balls: game.balls,
    playback,
    aim: aiming ? settings.aim : null,
    power: settings.power / 100,
    prediction,
    placement: game.phase === 'placing' ? placement : null,
  }
  const canvasRef = useTableCanvas(snapshot, finishPlayback)
  return { game, settings, shoot, restart, pointer, canvasRef, busy: Boolean(playback) }
}

const useTablePointer = (
  game: GameState,
  setGame: (update: (current: GameState) => GameState) => void,
  setAim: (aim: PathPoint) => void,
  setPlacement: (spot: (PathPoint & { ok: boolean }) | null) => void,
  aiming: boolean,
) => {
  const dragging = useRef(false)
  const track = useCallback(
    (event: PointerEvent<HTMLCanvasElement>) => {
      const point = pointerOnTable(event)
      if (game.phase === 'placing') {
        setPlacement({ ...point, ok: canPlaceCueBall(game.balls, point.x, point.y) })
        return
      }
      const aim = aiming && dragging.current ? aimToward(game, point) : null
      if (aim) setAim(aim)
    },
    [game, aiming, setAim, setPlacement],
  )
  const onPointerDown = useCallback(
    (event: PointerEvent<HTMLCanvasElement>) => {
      dragging.current = true
      event.currentTarget.setPointerCapture(event.pointerId)
      track(event)
    },
    [track],
  )
  const onPointerUp = useCallback(
    (event: PointerEvent<HTMLCanvasElement>) => {
      dragging.current = false
      if (game.phase !== 'placing') return
      const point = pointerOnTable(event)
      setGame((current) => placeCue(current, point.x, point.y))
      setPlacement(null)
    },
    [game.phase, setGame, setPlacement],
  )
  return { onPointerDown, onPointerMove: track, onPointerUp }
}

const useTableCanvas = (snapshot: SceneSnapshot, onDone: (playback: Playback) => void) => {
  const snapshotRef = useRef(snapshot)
  const doneRef = useRef(onDone)
  useLayoutEffect(() => {
    snapshotRef.current = snapshot
    doneRef.current = onDone
  })
  return useCallback(
    (canvas: HTMLCanvasElement | null) =>
      canvas
        ? startTableRenderer(
            canvas,
            () => snapshotRef.current,
            (playback) => doneRef.current(playback),
          )
        : undefined,
    [],
  )
}

export { speedOf, useBilliards }
export type { Spin }
