import {
  useCallback,
  useDeferredValue,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import type { Teammate } from '@/kernel/sdk.ts'
import type {
  AssistLevel,
  CueClearance,
  PathPoint,
  Prediction,
  Shot,
  SpinTip,
} from '@/plugins/games/billiards/model/billiards.types.ts'
import {
  CUE,
  DIFFICULTY_POCKET_SCALE,
  JUMP_SHOT,
} from '@/plugins/games/billiards/model/constants.ts'
import { jumpHeight } from '@/plugins/games/billiards/model/cue.helper.ts'
import { analyzeCueClearance } from '@/plugins/games/billiards/model/obstruction.helper.ts'
import { readOutcome, readPocketMap } from '@/plugins/games/billiards/model/outcome.helper.ts'
import { predictShot } from '@/plugins/games/billiards/model/prediction.helper.ts'
import {
  applyShot,
  callPocket,
  isRotation,
  legalTargets,
  lowestRemainingBall,
  needsPocketCall,
  placeCue,
} from '@/plugins/games/billiards/model/rules.reducer.ts'
import { simulateShot } from '@/plugins/games/billiards/model/simulate.helper.ts'
import { ZERO_SPIN } from '@/plugins/games/billiards/model/spin.helper.ts'
import type { BilliardsRuntime } from '@/plugins/games/billiards/model/sync.dto.ts'
import { rotateAim } from './aim.helper.ts'
import { useBilliardsSession, type BilliardsSession } from './billiards-session.hooks.ts'
import type { CameraView } from './camera-3d.helper.ts'
import { AIM_TUNING, POWER } from './render.constants.ts'
import { playShotAudio } from './sound.helper.ts'
import { useBilliardsKeyboard, useTablePointer } from './table-input.hooks.ts'
import { startTableRenderer, type Playback, type SceneSnapshot } from './table-renderer.helper.ts'

const CAMERA_ORDER: readonly CameraView[] = ['3d-eye', '3d-high', '2d']

const speedOf = (percent: number): number => CUE.maxSpeed * (percent / 100) ** POWER.exponent

const toShot = (aim: PathPoint, percent: number, spin: SpinTip, elevation: number): Shot => ({
  dirX: aim.x,
  dirY: aim.y,
  speed: speedOf(percent),
  side: spin.side,
  vertical: spin.vertical,
  elevation,
})

const useTeammatesList = (runtime: BilliardsRuntime): readonly Teammate[] => {
  const [mates, setMates] = useState<readonly Teammate[]>(() => runtime.teammates.get())
  useEffect(() => runtime.teammates.subscribe(setMates), [runtime.teammates])
  return mates
}

const useShotSettings = (maxAssist: AssistLevel) => {
  const [aim, setAim] = useState<PathPoint>({ x: 1, y: 0 })
  const [power, setPower] = useState<number>(POWER.defaultPercent)
  const [pullPower, setPullPower] = useState<number | null>(null)
  const [spin, setSpin] = useState<SpinTip>(ZERO_SPIN)
  const [elevation, setElevation] = useState<number>(0)
  const [autoResetSpin, setAutoResetSpin] = useState(true)
  const [fineAim, setFineAim] = useState(false)
  const [rawAssist, setAssist] = useState<AssistLevel>(1)
  const assist = Math.min(rawAssist, maxAssist) as AssistLevel

  const nudgeAim = useCallback(
    (steps: number) => {
      const stepRad = fineAim ? AIM_TUNING.fineButtonNudgeRadians : AIM_TUNING.buttonNudgeRadians
      setAim((current) => rotateAim(current, steps * stepRad))
    },
    [fineAim],
  )

  const toggleJump = useCallback(() => {
    if (elevation >= JUMP_SHOT.presetElevation) {
      setElevation(0)
      return
    }
    setElevation(JUMP_SHOT.presetElevation)
    setPower((current) => Math.max(current, JUMP_SHOT.presetPercent))
    setSpin(ZERO_SPIN)
  }, [elevation])

  return {
    toggleJump,
    aim,
    setAim,
    power,
    setPower,
    pullPower,
    setPullPower,
    spin,
    setSpin,
    elevation,
    setElevation,
    autoResetSpin,
    toggleAutoResetSpin: () => setAutoResetSpin((value) => !value),
    fineAim,
    toggleFineAim: () => setFineAim((value) => !value),
    assist,
    setAssist,
    nudgeAim,
  }
}

type ShotSettings = ReturnType<typeof useShotSettings>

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

const deriveTurnFlags = (session: BilliardsSession) => {
  const canAct =
    session.tab !== 'online' ||
    (session.online.room?.status === 'playing' &&
      session.myOnlineSeat !== null &&
      session.game.turn === session.myOnlineSeat)
  const mustCall = needsPocketCall(session.game)
  const aiming = session.game.phase === 'aiming' && !session.activePlayback && canAct
  const placing = session.game.phase === 'placing' && !session.activePlayback && canAct
  const pocketReady = !mustCall || session.game.calledPocket !== null
  const canShoot = aiming && pocketReady && !(session.tab === 'online' && session.online.busy)
  return { aiming, placing, mustCall, canShoot }
}

const useTableActions = (
  session: BilliardsSession,
  settings: ShotSettings,
  effectiveElevation: number,
  canShoot: boolean,
  mutedRef: { readonly current: boolean },
) => {
  const pocketScale = DIFFICULTY_POCKET_SCALE[session.activeRules.difficulty]
  const shootWithPower = useCallback(
    (overridePower?: number) => {
      if (!canShoot) return
      const chosen = overridePower ?? settings.power
      const fired = toShot(settings.aim, chosen, settings.spin, effectiveElevation)
      if (settings.autoResetSpin) {
        settings.setSpin(ZERO_SPIN)
        settings.setElevation(0)
      }
      if (session.tab === 'online') {
        session.online.shoot(fired)
        return
      }
      const result = simulateShot(session.game.balls, fired, { recordFrames: true, pocketScale })
      playShotAudio(result.events, chosen / 100, mutedRef.current)
      session.setActivePlayback({
        playback: { result, startedAt: performance.now() },
        source: 'local',
      })
    },
    [canShoot, effectiveElevation, mutedRef, pocketScale, session, settings],
  )

  const shoot = useCallback(() => shootWithPower(), [shootWithPower])

  const finishPlayback = useCallback(
    (done: Playback) => {
      const active = session.activePlayback
      if (active?.playback !== done) return
      session.setActivePlayback(null)
      if (active.source !== 'local') return
      const outcome = readOutcome(done.result.events)
      const pocketMap = readPocketMap(done.result.events)
      session.setLocalGame((state) => applyShot(state, done.result.final, outcome, pocketMap))
    },
    [session],
  )

  const onPlace = useCallback(
    (x: number, y: number) => {
      if (session.tab === 'online') session.online.place(x, y)
      else session.setLocalGame((current) => placeCue(current, x, y))
    },
    [session],
  )

  const onCallPocket = useCallback(
    (pocketId: number) => {
      if (session.tab === 'online') session.online.callPocket(pocketId)
      else session.setLocalGame((current) => callPocket(current, pocketId))
    },
    [session],
  )

  return { shoot, shootWithPower, finishPlayback, onPlace, onCallPocket }
}

const buildSnapshot = (
  session: BilliardsSession,
  settings: ShotSettings,
  flags: { aiming: boolean; placing: boolean; mustCall: boolean },
  viewState: {
    cameraView: CameraView
    elevation: number
    clearance: CueClearance
    prediction: Prediction | null
  },
): SceneSnapshot => {
  const previewPower = settings.pullPower ?? settings.power
  const { prediction } = viewState
  const legalFirstHit =
    !prediction || prediction.firstHit === null || legalTargets(session.game)(prediction.firstHit)
  const lowestBallId = isRotation(session.game.rules.variant)
    ? lowestRemainingBall(session.game.balls)
    : null
  return {
    balls: session.game.balls,
    playback: session.activePlayback?.playback ?? null,
    aim: flags.aiming ? settings.aim : null,
    power: previewPower / 100,
    pullPercent: settings.pullPower,
    spin: settings.spin,
    elevation: viewState.elevation,
    clearance: viewState.clearance,
    cameraView: viewState.cameraView,
    prediction,
    placement: flags.placing ? session.placement : null,
    lowestBallId,
    legalFirstHit,
    kitchenOnly: flags.placing && session.game.foulZoneActive === 'kitchen',
    needsPocketCall: flags.mustCall && flags.aiming,
    calledPocket: session.game.calledPocket,
  }
}

const useBilliards = (runtime: BilliardsRuntime) => {
  const [cameraView, setCameraView] = useState<CameraView>('3d-eye')
  const [rulesOpen, setRulesOpen] = useState(false)
  const [muted, setMuted] = useState(false)
  const mutedRef = useRef(muted)
  useLayoutEffect(() => {
    mutedRef.current = muted
  })

  const session = useBilliardsSession(runtime, mutedRef)
  const teammates = useTeammatesList(runtime)
  const settings = useShotSettings(session.activeRules.maxAssist)
  const flags = deriveTurnFlags(session)
  const clearance = useMemo(
    () => analyzeCueClearance(session.game.balls, settings.aim),
    [session.game.balls, settings.aim],
  )
  const effectiveElevation = Math.max(settings.elevation, clearance.minElevation)
  const shot = useMemo(
    () =>
      toShot(settings.aim, settings.pullPower ?? settings.power, settings.spin, effectiveElevation),
    [settings.aim, settings.pullPower, settings.power, settings.spin, effectiveElevation],
  )
  const deferredShot = useDeferredValue(shot)
  const pocketScale = DIFFICULTY_POCKET_SCALE[session.activeRules.difficulty]
  const prediction = useMemo(
    () =>
      flags.aiming
        ? predictShot(session.game.balls, deferredShot, settings.assist, pocketScale)
        : null,
    [flags.aiming, session.game.balls, deferredShot, settings.assist, pocketScale],
  )
  const actions = useTableActions(session, settings, effectiveElevation, flags.canShoot, mutedRef)

  useBilliardsKeyboard({
    enabled: flags.aiming && !rulesOpen,
    fineAim: settings.fineAim,
    setAim: settings.setAim,
    setPower: settings.setPower,
    setSpin: settings.setSpin,
    shoot: actions.shoot,
  })

  const pointer = useTablePointer({
    game: session.game,
    aim: settings.aim,
    elevation: effectiveElevation,
    cameraView,
    ...flags,
    fineAim: settings.fineAim,
    setAim: settings.setAim,
    setPower: settings.setPower,
    setPullPower: settings.setPullPower,
    onPullShoot: actions.shootWithPower,
    setPlacement: session.setPlacement,
    onPlace: actions.onPlace,
    onCallPocket: actions.onCallPocket,
  })

  const attachCanvas = useTableCanvas(
    buildSnapshot(session, settings, flags, {
      cameraView,
      elevation: effectiveElevation,
      clearance,
      prediction,
    }),
    actions.finishPlayback,
  )
  const cycleCamera = useCallback(() => {
    setCameraView(
      (current) => CAMERA_ORDER[(CAMERA_ORDER.indexOf(current) + 1) % CAMERA_ORDER.length],
    )
  }, [])

  return {
    ...session,
    teammates,
    cameraView,
    cycleCamera,
    clearance,
    jumpMeters: jumpHeight(shot),
    settings,
    canShoot: flags.canShoot,
    mustCall: flags.mustCall,
    rulesOpen,
    setRulesOpen,
    muted,
    toggleMute: () => setMuted((value) => !value),
    shoot: actions.shoot,
    invite: (uid: string) => void runtime.actions.invite(uid),
    pointer,
    attachCanvas,
    busy: Boolean(session.activePlayback),
  }
}

export { speedOf, useBilliards }
export type { SpinTip as Spin }
