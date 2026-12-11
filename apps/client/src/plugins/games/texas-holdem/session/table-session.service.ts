import type { Dispose, GameRoom } from '@/kernel/sdk.ts'
import { act } from '@/plugins/games/texas-holdem/model/bet.reducer.ts'
import type { BetAction } from '@/plugins/games/texas-holdem/model/betting.helper.ts'
import { DECK_SIZE, TIMING } from '@/plugins/games/texas-holdem/model/constants.ts'
import {
  pendingStep,
  readHole,
  revealHole,
  shuffleDeck,
  unlockCards,
} from '@/plugins/games/texas-holdem/model/crypto.reducer.ts'
import {
  createPermutation,
  unlockKey,
  type RandomBytes,
} from '@/plugins/games/texas-holdem/model/deck-lock.helper.ts'
import { StaleActionError } from '@/plugins/games/texas-holdem/model/hand-flow.helper.ts'
import { readTable, type TableState } from '@/plugins/games/texas-holdem/model/table.dto.ts'
import {
  canStartHand,
  setRunning,
  setSittingOut,
  startHand,
  timeoutHand,
  type Actor,
} from '@/plugins/games/texas-holdem/model/table.reducer.ts'
import type { CardMemo, MyCards } from './card-memo.helper.ts'
import type { KeyStore } from './key-store.helper.ts'

interface TableView {
  table: TableState | null
  loading: boolean
  busy: boolean
  error: string
  myCards: number[] | null
  myHistory: MyCards
}

interface SessionOptions {
  tableId: string
  uid: string
  name: string
  now(): number
  keys: KeyStore
  memo: CardMemo
  random: RandomBytes
}

type Reducer = (table: TableState, actor: Actor) => TableState

const initialTableView: TableView = {
  table: null,
  loading: true,
  busy: false,
  error: '',
  myCards: null,
  myHistory: {},
}

const STAGGER_MS = 1_500
const RETRY_MS = 3_000

class TableSession {
  private readonly stop: Dispose
  private view = initialTableView
  private working = 0
  private timer: ReturnType<typeof setTimeout> | null = null
  private disposed = false
  private pausedUntil = 0

  constructor(
    private readonly room: GameRoom<unknown>,
    private readonly options: SessionOptions,
    private readonly publish: (view: TableView) => void,
  ) {
    this.stop = room.subscribe(
      (value) => this.receive(value),
      (error) => this.update({ loading: false, error: error.message }),
    )
  }

  act(action: BetAction) {
    const hand = this.view.table?.hand
    const key = hand ? this.options.keys.get(this.options.tableId, hand.no) : null
    const unlock = key ? unlockKey(key) : null
    return this.run((table, actor) => act(table, action, actor, unlock), true)
  }

  deal() {
    return this.run((table, actor) => startHand(table, actor, true), true)
  }

  setRunning(running: boolean) {
    return this.run((table, actor) => setRunning(table, running, actor), true)
  }

  sitOut(sittingOut: boolean) {
    return this.run((table, actor) => setSittingOut(table, sittingOut, actor), true)
  }

  dispose() {
    this.disposed = true
    if (this.timer) clearTimeout(this.timer)
    this.stop()
  }

  private receive(value: unknown) {
    try {
      const table = readTable(value)
      const myCards = this.privateCards(table)
      this.update({ table, loading: false, myCards, myHistory: this.myHistory(table, myCards) })
      this.automate()
    } catch (error) {
      this.update({ loading: false, error: (error as Error).message })
    }
  }

  private privateCards(table: TableState | null): number[] | null {
    const hand = table?.hand
    if (!hand) return null
    const key = this.options.keys.get(this.options.tableId, hand.no)
    return key ? readHole(hand, this.options.uid, key) : null
  }

  private myHistory(table: TableState | null, cards: number[] | null): MyCards {
    if (!table) return {}
    const { memo, tableId } = this.options
    const openedAt = table.openedAt ?? 0
    return table.hand && cards
      ? memo.remember(tableId, openedAt, table.hand.no, cards)
      : memo.read(tableId, openedAt)
  }

  private update(patch: Partial<TableView>) {
    if (this.disposed) return
    this.view = { ...this.view, ...patch }
    this.publish(this.view)
  }

  private automate() {
    const table = this.view.table
    if (this.disposed || this.working > 0 || !table) return
    if (this.timer) clearTimeout(this.timer)
    const paused = this.pausedUntil - this.options.now()
    if (paused > 0) {
      this.timer = setTimeout(() => this.automate(), paused)
      return
    }
    const step = this.cryptoReducer(table)
    if (step) {
      void this.run(step, false)
      return
    }
    const wait = this.nudge(table)
    if (wait !== null) this.timer = setTimeout(() => this.automate(), Math.max(250, wait))
  }

  private cryptoReducer(table: TableState): Reducer | null {
    const hand = table.hand
    const step = pendingStep(table, this.options.uid)
    if (!hand || !step) return null
    const { keys, tableId, random } = this.options
    if (step === 'shuffle') {
      const key = keys.ensure(tableId, hand.no)
      const order = createPermutation(DECK_SIZE, random)
      return (current, actor) => shuffleDeck(current, actor, key, order)
    }
    const key = keys.get(tableId, hand.no)
    if (!key) {
      this.update({
        error: 'Your card key for this hand is not on this device. The hand will be cancelled.',
      })
      return null
    }
    return step === 'unlock'
      ? (current, actor) => unlockCards(current, actor, key)
      : (current, actor) => revealHole(current, actor, key)
  }

  private nudge(table: TableState): number | null {
    const seatIndex = table.seats.findIndex((seat) => seat?.uid === this.options.uid)
    if (seatIndex < 0) return null
    const now = this.options.now()
    const stagger = STAGGER_MS * (seatIndex + 1)
    const hand = table.hand
    if (hand && hand.phase !== 'done') {
      const due = hand.deadline + stagger - now
      if (due > 0) return due
      void this.run(timeoutHand, false)
      return null
    }
    if (!table.running) return null
    const due = (hand?.endedAt ?? 0) + TIMING.nextHandMs + stagger - now
    if (due > 0) return due
    if (canStartHand(table, now))
      void this.run((current, actor) => startHand(current, actor, false), false)
    return null
  }

  private async run(reducer: Reducer, manual: boolean): Promise<void> {
    if (this.working > 0 && !manual) return
    this.working += 1
    if (manual) this.update({ busy: true, error: '' })
    try {
      await this.room.transact((current, turn) => {
        const table = readTable(current)
        if (!table) throw new StaleActionError()
        const actor = { uid: this.options.uid, name: this.options.name, now: turn.now }
        return reducer(table, actor)
      })
    } catch (error) {
      if (!(error instanceof StaleActionError)) {
        if (!manual) this.pausedUntil = this.options.now() + RETRY_MS
        this.update({ error: (error as Error).message })
      }
    } finally {
      this.working -= 1
      if (manual) this.update({ busy: false })
      this.automate()
    }
  }
}

export { TableSession, initialTableView }
export type { TableView }
