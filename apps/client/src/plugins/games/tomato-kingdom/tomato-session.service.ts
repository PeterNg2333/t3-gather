import type {
  Dispose,
  GameRuntimeContext,
  OfficeSnapshot,
  PomodoroSeat,
  PomodoroState,
  Teammate,
  Uid,
} from '@/kernel/sdk.ts'
import { EMPTY_OFFICE_SNAPSHOT, OFFICE_LIMITS } from '@/shared/data/office.dto.ts'
import type {
  AmbientMode,
  SlackAlert,
  TomatoChannel,
  TomatoUiState,
} from '@/plugins/games/tomato-kingdom/channel.types.ts'
import {
  BREAK_PRESET_MINUTES,
  DEFAULT_FOCUS_MINUTES,
  MAX_BREAK_MINUTES,
  MAX_FOCUS_MINUTES,
  MIN_BREAK_MINUTES,
  MIN_FOCUS_MINUTES,
  SEAT_EXIT_GRACE_MS,
  SESSION_TICK_MS,
  SLACK_ALERT_TTL_MS,
} from '@/plugins/games/tomato-kingdom/constants.ts'
import { TomatoAudioSynth } from '@/plugins/games/tomato-kingdom/tomato-audio.helper.ts'
import {
  buildTeammateMap,
  buildTomatoUiState,
  clampMinutes,
  findConflictingSeatRedirect,
  findFirstFreeSeat,
  isInTomatoKingdom,
  shouldWritePomodoroCompletion,
  type TrackedSprinter,
} from '@/plugins/games/tomato-kingdom/tomato-session.helper.ts'

const createInitialTomatoState = (): TomatoUiState => ({
  pomodoro: null,
  status: 'idle',
  remainingMs: 0,
  durationMs: 0,
  completedCount: 0,
  mySeatIndex: null,
  seated: [],
  ambientMode: 'off',
  slackAlerts: [],
  synced: false,
})

class TomatoSession {
  private readonly disposers: Dispose[] = []
  private readonly presentSprinters = new Map<Uid, TrackedSprinter>()
  private slackAlerts: SlackAlert[] = []
  private alertSeq = 0
  private localPomodoro: PomodoroState | null = null
  private localSeats: Record<string, PomodoroSeat> = {}
  private completedSprintKey: string | null = null
  private completedBreakKey: string | null = null
  private claimedSeat = false
  private started = false
  private disposed = false
  private tickTimer: ReturnType<typeof setInterval> | null = null
  private currentState: TomatoUiState = createInitialTomatoState()

  constructor(
    private readonly runtime: GameRuntimeContext<TomatoChannel>,
    private readonly audio: TomatoAudioSynth = new TomatoAudioSynth(),
  ) {}

  get state(): TomatoUiState {
    return this.currentState
  }

  start(): void {
    if (this.started || this.disposed) return
    this.started = true

    if (this.runtime.office) {
      this.disposers.push(this.runtime.office.snapshot.subscribe(() => this.reconcile()))
    }

    this.disposers.push(
      this.runtime.teammates.subscribe(() => this.reconcile()),
      this.runtime.channel.on('tomato:request-sync', () => this.emitState()),
      this.runtime.channel.on('tomato:start-focus', ({ minutes }) => {
        void this.startFocus(minutes)
      }),
      this.runtime.channel.on('tomato:start-break', ({ minutes }) => {
        void this.startBreak(minutes)
      }),
      this.runtime.channel.on('tomato:stop', () => {
        void this.stopTimer()
      }),
      this.runtime.channel.on('tomato:claim-seat', ({ seatIndex }) => {
        void this.claimSeat(seatIndex)
      }),
      this.runtime.channel.on('tomato:leave-seat', () => {
        void this.leaveSeat()
      }),
      this.runtime.channel.on('tomato:set-ambient', ({ mode }) => this.setAmbientMode(mode)),
    )

    this.autoClaimFreeSeat()
    this.reconcile()

    this.tickTimer = globalThis.setInterval(() => this.tick(), SESSION_TICK_MS)
  }

  tick(): void {
    if (this.disposed) return
    this.reconcile()
  }

  async startFocus(minutes: number): Promise<void> {
    if (this.disposed) return
    const safeMinutes = clampMinutes(
      minutes,
      MIN_FOCUS_MINUTES,
      MAX_FOCUS_MINUTES,
      DEFAULT_FOCUS_MINUTES,
    )
    const durationMs = Math.min(OFFICE_LIMITS.pomodoroMaxDurationMs, safeMinutes * 60_000)
    await this.writePomodoro('focus', durationMs, this.readPomodoro()?.completedCount ?? 0)
  }

  async startBreak(minutes: number): Promise<void> {
    if (this.disposed) return
    const safeMinutes = clampMinutes(
      minutes,
      MIN_BREAK_MINUTES,
      MAX_BREAK_MINUTES,
      BREAK_PRESET_MINUTES,
    )
    const durationMs = Math.min(OFFICE_LIMITS.pomodoroMaxDurationMs, safeMinutes * 60_000)
    await this.writePomodoro('break', durationMs, this.readPomodoro()?.completedCount ?? 0)
  }

  async stopTimer(): Promise<void> {
    if (this.disposed) return
    await this.writePomodoro('idle', 0, this.readPomodoro()?.completedCount ?? 0)
  }

  async claimSeat(seatIndex: number): Promise<void> {
    if (this.disposed) return
    if (
      !Number.isInteger(seatIndex) ||
      seatIndex < 0 ||
      seatIndex >= OFFICE_LIMITS.pomodoroSeatCount
    ) {
      return
    }
    const seats = this.readSeats()
    const occupiedByOther = Object.entries(seats).some(
      ([uid, seat]) => uid !== this.runtime.me.uid && seat.seatIndex === seatIndex,
    )
    if (occupiedByOther) {
      this.runtime.actions.toast('That stump desk is already taken!', { tone: 'info' })
      return
    }
    if (this.runtime.office) {
      try {
        await this.runtime.office.claimPomodoroSeat(seatIndex)
        if (!this.disposed) this.claimedSeat = true
      } catch {
        this.claimedSeat = false
        this.runtime.actions.toast('Could not claim stump desk.', { tone: 'error' })
      }
      return
    }
    this.claimedSeat = true
    this.localSeats = {
      ...this.localSeats,
      [this.runtime.me.uid]: { seatIndex, joinedAt: this.runtime.now() },
    }
    this.reconcile()
  }

  async leaveSeat(): Promise<void> {
    if (this.disposed) return
    this.claimedSeat = false
    if (this.runtime.office) {
      await this.runtime.office.leavePomodoroSeat().catch(() => {})
      return
    }
    const next = { ...this.localSeats }
    delete next[this.runtime.me.uid]
    this.localSeats = next
    this.reconcile()
  }

  setAmbientMode(mode: AmbientMode): void {
    if (this.disposed) return
    this.audio.setMode(mode)
    this.reconcile()
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true

    if (this.tickTimer !== null) {
      globalThis.clearInterval(this.tickTimer)
      this.tickTimer = null
    }

    for (const dispose of this.disposers) dispose()
    this.disposers.length = 0

    const wasSeated = this.claimedSeat || Boolean(this.readSeats()[this.runtime.me.uid])
    this.claimedSeat = false
    if (wasSeated) {
      if (this.runtime.office) {
        void this.runtime.office.leavePomodoroSeat().catch(() => {})
      } else {
        const next = { ...this.localSeats }
        delete next[this.runtime.me.uid]
        this.localSeats = next
      }
    }

    this.presentSprinters.clear()
    this.slackAlerts = []
    this.audio.dispose()
  }

  private autoClaimFreeSeat(): void {
    const seats = this.readSeats()
    if (seats[this.runtime.me.uid]) {
      this.claimedSeat = true
      return
    }
    const freeSeat = findFirstFreeSeat(seats)
    if (freeSeat !== null) void this.claimSeat(freeSeat)
  }

  private readSnapshot(): OfficeSnapshot {
    return this.runtime.office?.snapshot.get() ?? EMPTY_OFFICE_SNAPSHOT
  }

  private readPomodoro(): PomodoroState | null {
    return this.runtime.office ? this.readSnapshot().pomodoro : this.localPomodoro
  }

  private readSeats(): Readonly<Record<string, PomodoroSeat>> {
    return this.runtime.office ? this.readSnapshot().pomodoroSeats : this.localSeats
  }

  private async writePomodoro(
    status: PomodoroState['status'],
    durationMs: number,
    completedCount: number,
  ): Promise<void> {
    if (this.runtime.office) {
      await this.runtime.office.setPomodoro({ status, durationMs, completedCount }).catch(() => {
        this.runtime.actions.toast('Could not update Pomodoro timer.', { tone: 'error' })
      })
      return
    }
    const now = this.runtime.now()
    this.localPomodoro = {
      status,
      durationMs,
      startedAt: now,
      endsAt: status === 'idle' ? now : now + durationMs,
      starterUid: this.runtime.me.uid,
      completedCount,
    }
    this.reconcile()
  }

  private reconcile(): void {
    if (this.disposed) return
    const now = this.runtime.now()
    const pomodoro = this.readPomodoro()
    const seats = this.readSeats()
    const teammateMap = buildTeammateMap(this.runtime.teammates.get())

    const redirectSeat = findConflictingSeatRedirect(this.runtime.me.uid, seats)
    if (redirectSeat !== null) {
      void this.claimSeat(redirectSeat)
    }

    if (this.slackAlerts.length > 0) {
      this.slackAlerts = this.slackAlerts.filter(
        (alert) => now - alert.createdAt <= SLACK_ALERT_TTL_MS,
      )
    }
    this.detectSlackers(now, pomodoro, seats, teammateMap)
    this.checkTimerCompletion(now, pomodoro, seats, teammateMap)
    this.currentState = buildTomatoUiState({
      me: this.runtime.me,
      now,
      pomodoro,
      seats: this.readSeats(),
      teammateMap,
      ambientMode: this.audio.mode,
      slackAlerts: this.slackAlerts,
    })
    this.emitState()
  }

  private detectSlackers(
    now: number,
    pomodoro: PomodoroState | null,
    seats: Readonly<Record<string, PomodoroSeat>>,
    teammateMap: ReadonlyMap<Uid, Teammate>,
  ): void {
    const focusRunning = pomodoro !== null && pomodoro.status === 'focus' && pomodoro.endsAt > now
    for (const [uid, tracked] of [...this.presentSprinters.entries()]) {
      const teammate = teammateMap.get(uid)
      const stillInKingdom = Boolean(teammate?.online && isInTomatoKingdom(teammate.location))
      if (!stillInKingdom) {
        this.presentSprinters.delete(uid)
        if (focusRunning) this.emitSlackAlert(uid, tracked, teammate, now)
        continue
      }
      this.updateTrackedSprinter(uid, tracked, seats[uid], teammate, now)
    }
    for (const [uid, seat] of Object.entries(seats)) {
      if (uid === this.runtime.me.uid) continue
      const teammate = teammateMap.get(uid)
      if (!teammate?.online || !isInTomatoKingdom(teammate.location)) continue
      this.presentSprinters.set(uid, {
        seatIndex: seat.seatIndex,
        displayName: teammate.displayName,
        unseatedAt: null,
      })
    }
  }

  private updateTrackedSprinter(
    uid: Uid,
    tracked: TrackedSprinter,
    currentSeat: PomodoroSeat | undefined,
    teammate: Teammate | undefined,
    now: number,
  ): void {
    if (currentSeat) {
      tracked.seatIndex = currentSeat.seatIndex
      tracked.displayName = teammate?.displayName ?? tracked.displayName
      tracked.unseatedAt = null
      return
    }
    if (tracked.unseatedAt === null) {
      tracked.unseatedAt = now
      return
    }
    if (now - tracked.unseatedAt > SEAT_EXIT_GRACE_MS) {
      this.presentSprinters.delete(uid)
    }
  }

  private emitSlackAlert(
    uid: Uid,
    tracked: TrackedSprinter,
    teammate: Teammate | undefined,
    now: number,
  ): void {
    const message = `${tracked.displayName} snuck out mid-sprint! 👀`
    let destination = 'away'
    if (!teammate || !teammate.online) destination = 'offline'
    else if (teammate.location?.area === 'lobby') destination = 'lobby'
    else if (teammate.location?.area === 'game') destination = teammate.location.gameId
    this.alertSeq += 1
    const alert: SlackAlert = {
      id: `slack-${uid}-${now}-${this.alertSeq}`,
      uid,
      displayName: tracked.displayName,
      seatIndex: tracked.seatIndex,
      message,
      createdAt: now,
      destination,
    }
    this.slackAlerts = [...this.slackAlerts.slice(-5), alert]
    this.runtime.actions.toast(message, { tone: 'warning' })
  }

  private checkTimerCompletion(
    now: number,
    pomodoro: PomodoroState | null,
    seats: Readonly<Record<string, PomodoroSeat>>,
    teammateMap: ReadonlyMap<Uid, Teammate>,
  ): void {
    if (!pomodoro || pomodoro.status === 'idle' || pomodoro.endsAt <= 0 || now < pomodoro.endsAt) {
      return
    }
    const key = `${pomodoro.status}:${pomodoro.startedAt}:${pomodoro.endsAt}:${pomodoro.starterUid}`
    const shouldWrite = shouldWritePomodoroCompletion(
      this.runtime.me.uid,
      pomodoro,
      seats,
      teammateMap,
    )
    if (pomodoro.status === 'focus') {
      if (this.completedSprintKey === key) return
      this.completedSprintKey = key
      const nextCompleted = Math.min(99_999, pomodoro.completedCount + 1)
      this.audio.playCompleteChime()
      this.runtime.channel.emit('tomato:celebrate', { completedCount: nextCompleted })
      this.runtime.actions.toast('Focus sprint complete! 🍅 Great work!', { tone: 'success' })
      if (shouldWrite) void this.writePomodoro('idle', 0, nextCompleted)
      return
    }
    if (this.completedBreakKey === key) return
    this.completedBreakKey = key
    this.audio.playCompleteChime()
    this.runtime.actions.toast('Break finished! Ready for another tomato? 🍅', { tone: 'info' })
    if (shouldWrite) void this.writePomodoro('idle', 0, pomodoro.completedCount)
  }

  private emitState(): void {
    this.runtime.channel.emit('tomato:state', this.currentState)
  }
}

export { TomatoSession, createInitialTomatoState }
