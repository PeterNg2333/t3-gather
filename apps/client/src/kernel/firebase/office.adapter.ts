import {
  onDisconnect,
  onValue,
  ref,
  remove,
  runTransaction,
  serverTimestamp,
  set,
  type Database,
  type DatabaseReference,
} from 'firebase/database'
import { createStore, type StoreApi } from 'zustand/vanilla'
import { PRESENCE_SYNC, RTDB_PATHS } from '@/kernel/firebase/constants.ts'
import {
  parseOfficePayload,
  parseOfficeSnapshot,
} from '@/kernel/firebase/office-snapshot.helper.ts'
import type {
  OfficePort,
  SaveLunchPlaceInput,
  SendKudosInput,
  SetPomodoroInput,
  SpinRouletteInput,
  StartPollInput,
} from '@/kernel/ports/office.port.ts'
import {
  EMPTY_OFFICE_SNAPSHOT,
  OFFICE_LIMITS,
  OfficeBellSchema,
  type DeskSignPresetId,
  type OfficeSnapshot,
} from '@/shared/data/office.dto.ts'
import { computeRouletteWinner, hashSeed } from '@/shared/helpers/office.helper.ts'
import type { Dispose, Readable, Uid } from '@/shared/types.ts'

interface OfficeAdapterOptions {
  uid: Uid
  now(): number
}

const makeSafeId = (): string => crypto.randomUUID().replace(/[^A-Za-z0-9_-]/g, '')

class OfficeAdapter implements OfficePort {
  readonly snapshot: Readable<OfficeSnapshot>
  private readonly database: Database
  private readonly uid: Uid
  private readonly now: () => number
  private readonly store: StoreApi<OfficeSnapshot>
  private readonly deskSignRef: DatabaseReference
  private readonly bellClapRef: DatabaseReference
  private readonly pomodoroSeatRef: DatabaseReference
  private readonly cleanups: Dispose[] = []
  private overflowKudosIds: readonly string[] = []
  private pendingClap: { bellId: string; count: number } | null = null
  private started = false

  constructor(database: Database, options: OfficeAdapterOptions) {
    this.database = database
    this.uid = options.uid
    this.now = options.now
    this.store = createStore<OfficeSnapshot>()(() => EMPTY_OFFICE_SNAPSHOT)
    this.snapshot = {
      get: () => this.store.getState(),
      subscribe: (listener) => this.store.subscribe((value) => listener(value)),
    }
    this.deskSignRef = ref(database, `${RTDB_PATHS.office}/deskSigns/${options.uid}`)
    this.bellClapRef = ref(database, `${RTDB_PATHS.office}/bellClaps/${options.uid}`)
    this.pomodoroSeatRef = ref(database, `${RTDB_PATHS.office}/pomodoroSeats/${options.uid}`)
  }

  start(): void {
    if (this.started) return
    this.started = true
    this.cleanups.push(
      onValue(ref(this.database, RTDB_PATHS.office), (snap) => {
        const parsed = parseOfficePayload(snap.val())
        this.overflowKudosIds = parsed.overflowKudosIds
        const syncedClap = parsed.snapshot.bellClaps[this.uid]
        if (
          this.pendingClap &&
          syncedClap?.bellId === this.pendingClap.bellId &&
          syncedClap.count >= this.pendingClap.count
        ) {
          this.pendingClap = null
        }
        this.store.setState(parsed.snapshot, true)
      }),
      onValue(ref(this.database, RTDB_PATHS.connected), (snap) => {
        if (snap.val() === true) {
          void Promise.all([
            onDisconnect(this.deskSignRef).remove(),
            onDisconnect(this.bellClapRef).remove(),
            onDisconnect(this.pomodoroSeatRef).remove(),
          ]).catch((error) => console.warn('Office disconnect hooks failed', error))
        }
      }),
    )
  }

  async stop(): Promise<void> {
    if (!this.started) return
    this.started = false
    this.pendingClap = null
    this.overflowKudosIds = []
    this.cleanups.splice(0).forEach((cleanup) => cleanup())
    const cleanup = Promise.all([
      onDisconnect(this.deskSignRef).cancel(),
      onDisconnect(this.bellClapRef).cancel(),
      onDisconnect(this.pomodoroSeatRef).cancel(),
      remove(this.deskSignRef),
      remove(this.bellClapRef),
      remove(this.pomodoroSeatRef),
    ])
    await Promise.race([
      cleanup.catch((error) => console.warn('Office cleanup failed', error)),
      new Promise((resolve) => setTimeout(resolve, PRESENCE_SYNC.stopTimeoutMs)),
    ])
    this.store.setState(EMPTY_OFFICE_SNAPSHOT, true)
  }

  async startPoll(input: StartPollInput): Promise<void> {
    const question = input.question.trim().slice(0, OFFICE_LIMITS.questionMax)
    const optionA = input.optionA.trim().slice(0, OFFICE_LIMITS.optionMax)
    const optionB = input.optionB.trim().slice(0, OFFICE_LIMITS.optionMax)
    if (!question || !optionA || !optionB) return
    const duration = Math.min(
      OFFICE_LIMITS.pollDurationMaxMs,
      Math.max(OFFICE_LIMITS.pollDurationMinMs, Math.round(input.durationMs)),
    )
    const now = Math.round(this.now())
    await set(ref(this.database, `${RTDB_PATHS.office}/poll`), {
      id: makeSafeId(),
      question,
      optionA,
      optionB,
      creatorUid: this.uid,
      startedAt: now,
      endsAt: now + duration,
    })
  }

  async clearPoll(): Promise<void> {
    await remove(ref(this.database, `${RTDB_PATHS.office}/poll`))
  }

  async spinRoulette(input: SpinRouletteInput): Promise<void> {
    const items = input.items
      .slice(0, OFFICE_LIMITS.rouletteMaxItems)
      .map((item) => ({
        id: item.id,
        label: item.label.trim().slice(0, OFFICE_LIMITS.rouletteLabelMax),
        ...(item.openRiceUrl ? { openRiceUrl: item.openRiceUrl } : {}),
        ...(item.mapsUrl ? { mapsUrl: item.mapsUrl } : {}),
        ...(item.uid ? { uid: item.uid } : {}),
      }))
      .filter((item) => item.label.length > 0)
    if (items.length < OFFICE_LIMITS.rouletteMinItems) return
    const spinId = makeSafeId()
    const now = Math.round(this.now())
    const seed = hashSeed(`${spinId}:${now}:${this.uid}`)
    const winnerIndex = computeRouletteWinner(seed, items.length)
    await set(ref(this.database, `${RTDB_PATHS.office}/roulette`), {
      spinId,
      mode: input.mode,
      seed,
      items,
      winnerIndex,
      spinnerUid: this.uid,
      startedAt: now,
    })
  }

  async saveLunchPlace(input: SaveLunchPlaceInput): Promise<void> {
    const name = input.name.trim().slice(0, OFFICE_LIMITS.placeNameMax)
    if (!name) return
    const existing = this.store.getState().lunchPlaces
    const id = input.id ?? makeSafeId()
    if (!existing.some((place) => place.id === id) && existing.length >= OFFICE_LIMITS.maxPlaces) {
      throw new Error(`Pocket list is full (${OFFICE_LIMITS.maxPlaces} places max).`)
    }
    await set(ref(this.database, `${RTDB_PATHS.office}/lunchPlaces/${id}`), {
      id,
      name,
      category: input.category,
      ...(input.openRiceUrl ? { openRiceUrl: input.openRiceUrl.trim() } : {}),
      ...(input.mapsUrl ? { mapsUrl: input.mapsUrl.trim() } : {}),
      addedBy: this.uid,
      updatedAt: Math.round(this.now()),
    })
  }

  async removeLunchPlace(placeId: string): Promise<void> {
    await remove(ref(this.database, `${RTDB_PATHS.office}/lunchPlaces/${placeId}`))
  }

  async ringBell(message: string): Promise<boolean> {
    const cleaned = message.trim().slice(0, OFFICE_LIMITS.bellMessageMax)
    const now = Math.round(this.now())
    const current = this.store.getState().bell
    if (current && now - current.rungAt < OFFICE_LIMITS.bellCooldownMs) {
      return false
    }
    const bellId = makeSafeId()
    const result = await runTransaction(
      ref(this.database, `${RTDB_PATHS.office}/bell`),
      (raw: unknown) => {
        const parsed = OfficeBellSchema.safeParse(raw)
        if (
          parsed.success &&
          Math.round(this.now()) - parsed.data.rungAt < OFFICE_LIMITS.bellCooldownMs
        ) {
          return
        }
        return {
          id: bellId,
          ringerUid: this.uid,
          message: cleaned,
          rungAt: serverTimestamp(),
        }
      },
      { applyLocally: false },
    )
    return result.committed
  }

  async clapBell(bellId: string): Promise<void> {
    const synced = this.store.getState().bellClaps[this.uid]
    const syncedCount = synced && synced.bellId === bellId ? synced.count : 0
    const pendingCount = this.pendingClap?.bellId === bellId ? this.pendingClap.count : 0
    const nextCount = Math.min(99, Math.max(syncedCount, pendingCount) + 1)
    this.pendingClap = { bellId, count: nextCount }
    await set(this.bellClapRef, {
      bellId,
      count: nextCount,
      updatedAt: Math.round(this.now()),
    })
  }

  async setPomodoro(input: SetPomodoroInput): Promise<void> {
    const now = Math.round(this.now())
    const duration = Math.min(
      OFFICE_LIMITS.pomodoroMaxDurationMs,
      Math.max(0, Math.round(input.durationMs)),
    )
    await set(ref(this.database, `${RTDB_PATHS.office}/pomodoro`), {
      status: input.status,
      durationMs: duration,
      startedAt: now,
      endsAt: input.status === 'idle' ? now : now + duration,
      starterUid: this.uid,
      completedCount: Math.max(0, Math.min(99_999, Math.round(input.completedCount))),
    })
  }

  async claimPomodoroSeat(seatIndex: number): Promise<void> {
    if (
      !Number.isInteger(seatIndex) ||
      seatIndex < 0 ||
      seatIndex >= OFFICE_LIMITS.pomodoroSeatCount
    ) {
      return
    }
    await set(this.pomodoroSeatRef, {
      seatIndex,
      joinedAt: Math.round(this.now()),
    })
  }

  async leavePomodoroSeat(): Promise<void> {
    await remove(this.pomodoroSeatRef)
  }

  async setDeskSign(presetId: DeskSignPresetId, label?: string): Promise<void> {
    const trimmed = label?.trim().slice(0, OFFICE_LIMITS.deskSignLabelMax)
    await set(this.deskSignRef, {
      presetId,
      ...(trimmed ? { label: trimmed } : {}),
      updatedAt: Math.round(this.now()),
    })
  }

  async clearDeskSign(): Promise<void> {
    await remove(this.deskSignRef)
  }

  async sendKudos(input: SendKudosInput): Promise<void> {
    const message = input.message.trim().slice(0, OFFICE_LIMITS.kudosMessageMax)
    if (!message || input.toUid === this.uid) return
    const id = makeSafeId()
    await set(ref(this.database, `${RTDB_PATHS.office}/kudos/${id}`), {
      id,
      fromUid: this.uid,
      toUid: input.toUid,
      badge: input.badge,
      message,
      createdAt: Math.round(this.now()),
    })
    const current = this.store.getState().kudos
    const toRemove = new Set<string>(this.overflowKudosIds)
    if (current.length >= OFFICE_LIMITS.maxKudosEntries) {
      for (const entry of current.slice(OFFICE_LIMITS.maxKudosEntries - 1)) {
        toRemove.add(entry.id)
      }
    }
    if (toRemove.size === 0) return
    this.overflowKudosIds = []
    await Promise.all(
      [...toRemove].map((entryId) =>
        remove(ref(this.database, `${RTDB_PATHS.office}/kudos/${entryId}`)).catch(() => undefined),
      ),
    )
  }
}

export { OfficeAdapter, parseOfficeSnapshot }
export type { OfficeAdapterOptions }
