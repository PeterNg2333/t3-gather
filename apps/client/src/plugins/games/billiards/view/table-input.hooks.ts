import { useCallback, useEffect, useMemo, useRef, type PointerEvent } from 'react'
import type { PathPoint, SpinTip } from '@/plugins/games/billiards/model/billiards.types.ts'
import { CUE_BALL_ID } from '@/plugins/games/billiards/model/constants.ts'
import { canPlaceCueBallInZone } from '@/plugins/games/billiards/model/rack.helper.ts'
import type { GameState } from '@/plugins/games/billiards/model/rules.reducer.ts'
import { ZERO_SPIN } from '@/plugins/games/billiards/model/spin.helper.ts'
import {
  aimTowardPoint,
  findTappedBall,
  findTappedPocket,
  horizontalPanDelta,
  isOnCueBallHandle,
  isOnCueStick,
  isOutsideCueDeadzone,
  projectionAlongAim,
  pullPercentFromAxis,
  rotateAim,
} from './aim.helper.ts'
import { createTableCamera, screenToFelt3D, type CameraView } from './camera-3d.helper.ts'
import { AIM_TUNING, CANVAS, POWER } from './render.constants.ts'
import { toMeters } from './table-art.helper.ts'

interface PointerHookArgs {
  game: GameState
  aim: PathPoint
  elevation: number
  cameraView: CameraView
  aiming: boolean
  canShoot: boolean
  placing: boolean
  mustCall: boolean
  fineAim: boolean
  setAim: (update: (current: PathPoint) => PathPoint) => void
  setPower: (power: number) => void
  setPullPower: (power: number | null) => void
  onPullShoot: (power: number) => void
  setPlacement: (spot: (PathPoint & { ok: boolean }) | null) => void
  onPlace: (x: number, y: number) => void
  onCallPocket: (pocketId: number) => void
}

interface KeyboardHookArgs {
  enabled: boolean
  fineAim: boolean
  setAim: (update: (current: PathPoint) => PathPoint) => void
  setPower: (update: (current: number) => number) => void
  setSpin: (spin: SpinTip) => void
  shoot: () => void
}

type DragMode = 'none' | 'cue-steer' | 'pan' | 'pull' | 'pull-3d' | 'place'

interface DragState {
  mode: DragMode
  moved: boolean
  startX: number
  startY: number
  lastX: number
  startAlong: number
  lockedAim: PathPoint
  livePull: number
}

const IDLE_DRAG: DragState = {
  mode: 'none',
  moved: false,
  startX: 0,
  startY: 0,
  lastX: 0,
  startAlong: 0,
  lockedAim: { x: 1, y: 0 },
  livePull: 0,
}

const PULL_3D_PIXELS = 210

const canvasPixel = (event: PointerEvent<HTMLCanvasElement>): PathPoint => {
  const rect = event.currentTarget.getBoundingClientRect()
  const scale = Math.min(rect.width / CANVAS.width, rect.height / CANVAS.height)
  const offsetX = (rect.width - CANVAS.width * scale) / 2
  const offsetY = (rect.height - CANVAS.height * scale) / 2
  return {
    x: (event.clientX - rect.left - offsetX) / scale,
    y: (event.clientY - rect.top - offsetY) / scale,
  }
}

const tablePointFromEvent = (
  event: PointerEvent<HTMLCanvasElement>,
  cameraView: CameraView,
  cue: PathPoint | null,
  aim: PathPoint,
  elevation: number,
): PathPoint | null => {
  const px = canvasPixel(event)
  if (cameraView === '2d') return toMeters(px.x, px.y)
  const origin = cue ?? { x: 0.635, y: 0.635 }
  const camera = createTableCamera(cameraView, origin, aim, elevation, false)
  return screenToFelt3D(camera, px.x, px.y)
}

const isEditableTarget = (target: EventTarget | null): boolean => {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable
}

const rotationForKey = (key: string, fine: boolean): number => {
  const step = fine ? AIM_TUNING.fineButtonNudgeRadians : AIM_TUNING.buttonNudgeRadians
  if (key === 'ArrowLeft' || key === 'a' || key === 'A') return step
  if (key === 'ArrowRight' || key === 'd' || key === 'D') return -step
  return 0
}

const powerDeltaForKey = (key: string): number => {
  if (key === 'ArrowUp') return POWER.stepPercent
  if (key === 'ArrowDown') return -POWER.stepPercent
  return 0
}

const useEscapeKey = (onEscape: () => void) => {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onEscape()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onEscape])
}

const useBilliardsKeyboard = ({
  enabled,
  fineAim,
  setAim,
  setPower,
  setSpin,
  shoot,
}: KeyboardHookArgs) => {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!enabled || isEditableTarget(event.target)) return
      const rotation = rotationForKey(event.key, fineAim || event.shiftKey)
      if (rotation !== 0) {
        event.preventDefault()
        setAim((current) => rotateAim(current, rotation))
        return
      }
      const deltaPower = powerDeltaForKey(event.key)
      if (deltaPower !== 0) {
        event.preventDefault()
        setPower((value) =>
          Math.min(POWER.maxPercent, Math.max(POWER.minPercent, value + deltaPower)),
        )
        return
      }
      if (event.key === 'c' || event.key === 'C') {
        setSpin(ZERO_SPIN)
        return
      }
      if (event.key === ' ' && !(event.target instanceof HTMLButtonElement)) {
        event.preventDefault()
        shoot()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [enabled, fineAim, setAim, setPower, setSpin, shoot])
}

const startDrag = (
  args: PointerHookArgs,
  cueBall: PathPoint,
  point: PathPoint | null,
  event: PointerEvent<HTMLCanvasElement>,
): DragState => {
  const base: DragState = {
    ...IDLE_DRAG,
    startX: event.clientX,
    startY: event.clientY,
    lastX: event.clientX,
    lockedAim: args.aim,
  }
  if (args.cameraView !== '2d') {
    if (args.canShoot && event.button === 2) {
      args.setPullPower(0)
      return { ...base, mode: 'pull-3d' }
    }
    return { ...base, mode: 'pan' }
  }
  if (!point) return { ...base, mode: 'pan' }
  if (isOnCueBallHandle(cueBall, point)) return { ...base, mode: 'cue-steer' }
  if (args.canShoot && isOnCueStick(cueBall, args.aim, point)) {
    const startAlong = projectionAlongAim(cueBall, args.aim, point)
    args.setPullPower(0)
    return { ...base, mode: 'pull', startAlong }
  }
  return { ...base, mode: 'pan' }
}

const applyDragMove = (
  args: PointerHookArgs,
  state: DragState,
  cueBall: PathPoint,
  point: PathPoint | null,
  event: PointerEvent<HTMLCanvasElement>,
): void => {
  if (state.mode === 'pull' && point) {
    const currentAlong = projectionAlongAim(cueBall, state.lockedAim, point)
    const percent = pullPercentFromAxis(state.startAlong, currentAlong)
    state.livePull = percent
    args.setPullPower(percent)
    return
  }
  if (state.mode === 'pull-3d') {
    const dy = Math.max(0, event.clientY - state.startY)
    const percent = Math.min(POWER.maxPercent, Math.round((dy / PULL_3D_PIXELS) * POWER.maxPercent))
    state.livePull = percent
    args.setPullPower(percent)
    return
  }
  if (state.mode === 'cue-steer' && point && isOutsideCueDeadzone(cueBall, point)) {
    const direct = aimTowardPoint(cueBall, point)
    if (direct) args.setAim(() => direct)
    return
  }
  const dx = event.clientX - state.lastX
  state.lastX = event.clientX
  if (dx === 0) return
  const delta = horizontalPanDelta(dx, args.fineAim || event.shiftKey)
  args.setAim((current) => rotateAim(current, delta))
}

const resolveTap = (args: PointerHookArgs, cueBall: PathPoint, point: PathPoint | null): void => {
  if (!point) return
  if (args.mustCall) {
    const pocket = findTappedPocket(point)
    if (pocket !== null) {
      args.onCallPocket(pocket)
      return
    }
  }
  const ball = findTappedBall(args.game.balls, point)
  if (!ball) return
  const locked = aimTowardPoint(cueBall, ball)
  if (locked) args.setAim(() => locked)
}

const useTablePointer = (args: PointerHookArgs) => {
  const drag = useRef<DragState>({ ...IDLE_DRAG })

  const cueBall = useMemo(
    () => args.game.balls.find((ball) => ball.id === CUE_BALL_ID && !ball.pocketed) ?? null,
    [args.game.balls],
  )

  const previewPlacement = useCallback(
    (point: PathPoint | null) => {
      if (!point) return
      args.setPlacement({
        ...point,
        ok: canPlaceCueBallInZone(args.game.balls, point.x, point.y, args.game.foulZoneActive),
      })
    },
    [args],
  )

  const onPointerDown = useCallback(
    (event: PointerEvent<HTMLCanvasElement>) => {
      const point = tablePointFromEvent(event, args.cameraView, cueBall, args.aim, args.elevation)
      if (args.placing) {
        drag.current = { ...IDLE_DRAG, mode: 'place' }
        event.currentTarget.setPointerCapture(event.pointerId)
        previewPlacement(point)
        return
      }
      if (!args.aiming || !cueBall) return
      event.currentTarget.setPointerCapture(event.pointerId)
      drag.current = startDrag(args, cueBall, point, event)
    },
    [args, cueBall, previewPlacement],
  )

  const onPointerMove = useCallback(
    (event: PointerEvent<HTMLCanvasElement>) => {
      const point = tablePointFromEvent(event, args.cameraView, cueBall, args.aim, args.elevation)
      if (args.placing) {
        previewPlacement(point)
        return
      }
      const state = drag.current
      if (!args.aiming || state.mode === 'none' || !cueBall) return
      if (
        Math.hypot(event.clientX - state.startX, event.clientY - state.startY) >=
        AIM_TUNING.dragThresholdPx
      ) {
        state.moved = true
      }
      if (state.moved || state.mode === 'pull' || state.mode === 'pull-3d') {
        applyDragMove(args, state, cueBall, point, event)
      }
    },
    [args, cueBall, previewPlacement],
  )

  const onPointerUp = useCallback(
    (event: PointerEvent<HTMLCanvasElement>) => {
      const state = drag.current
      drag.current = { ...IDLE_DRAG }
      const point = tablePointFromEvent(event, args.cameraView, cueBall, args.aim, args.elevation)
      if (state.mode === 'place' && args.placing && point) {
        args.onPlace(point.x, point.y)
        args.setPlacement(null)
        return
      }
      if (state.mode === 'pull' || state.mode === 'pull-3d') {
        args.setPullPower(null)
        if (state.livePull >= POWER.cancelThreshold) {
          args.setPower(state.livePull)
          args.onPullShoot(state.livePull)
        }
        return
      }
      if (args.aiming && !state.moved && cueBall) resolveTap(args, cueBall, point)
    },
    [args, cueBall],
  )

  const onPointerCancel = useCallback(() => {
    drag.current = { ...IDLE_DRAG }
    args.setPullPower(null)
    args.setPlacement(null)
  }, [args])

  return { onPointerDown, onPointerMove, onPointerUp, onPointerCancel }
}

export { useBilliardsKeyboard, useEscapeKey, useTablePointer }
