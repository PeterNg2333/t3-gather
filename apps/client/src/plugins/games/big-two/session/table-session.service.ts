import type { Dispose, GameRoom } from '@/kernel/sdk.ts'
import { cardValue, DIAMOND3 } from '@/plugins/games/big-two/model/cards.catalog.ts'
import { BIG_TWO_PLUGIN_ID, DECK_SIZE, TIMING } from '@/plugins/games/big-two/model/constants.ts'
import {
  createPermutation,
  type RandomBytes,
} from '@/plugins/games/big-two/model/deck-lock.helper.ts'
import { createDropWatch } from '@/plugins/games/big-two/model/drop-watch.helper.ts'
import {
  applyAutoMove,
  declareDiamond3,
  expireCrypto,
  passTurn,
  pendingStep,
  playCards,
  readHand,
  revealKey,
  shuffleDeck,
  startGame,
  unlockCards,
  type CryptoStep,
  type OwnCard,
} from '@/plugins/games/big-two/model/game.reducer.ts'
import {
  endRoomOnTimeout,
  idlePlayer,
  pauseGame,
  resumeGame,
} from '@/plugins/games/big-two/model/pause.reducer.ts'
import {
  StaleActionError,
  endRoom,
  isActive,
  startIssue,
  type Actor,
} from '@/plugins/games/big-two/model/table.reducer.ts'
import {
  readTable,
  type GamePhase,
  type TableState,
} from '@/plugins/games/big-two/model/table.dto.ts'
import type { KeyStore } from './key-store.helper.ts'

interface PresenceEntry {
  uid: string
  online: boolean
  location: { area: string; gameId?: string } | null
}

interface PresenceSource {
  get(): readonly PresenceEntry[]
  subscribe(listener: () => void): Dispose
}

interface TableView {
  table: TableState | null
  loading: boolean
  busy: boolean
  error: string
  myHand: OwnCard[] | null
}

interface SessionOptions {
  tableId: string
  uid: string
  name: string
  now(): number
  keys: KeyStore
  random: RandomBytes
  presence?: PresenceSource
}

type Reducer = (table: TableState, actor: Actor) => TableState

const initialTableView: TableView = {
  table: null,
  loading: true,
  busy: false,
  error: '',
  myHand: null,
}

const CRYPTO_PHASES: readonly GamePhase[] = ['shuffle', 'deal', 'scoring']

const seatedUids = (table: TableState) => table.seats.flatMap((seat) => (seat ? [seat.uid] : []))

class TableSession {
  private readonly stop: Dispose
  private readonly stopPresence: Dispose
  private readonly dropWatch = createDropWatch(TIMING.graceMs)
  private readonly present = new Set<string>()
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
    const presence = options.presence
    if (presence) {
      this.refreshPresence(presence)
      this.stopPresence = presence.subscribe(() => {
        this.refreshPresence(presence)
        this.automate()
      })
    } else {
      this.stopPresence = () => undefined
    }
  }

  startGame() {
    return this.run((table, actor) => startGame(table, actor), true)
  }

  play(selected: readonly number[]) {
    const cards = [...selected].sort((left, right) => cardValue(left) - cardValue(right))
    return this.runWithKey((table, actor, hand) => {
      const positions = cards.map((card) => {
        const found = hand.find((entry) => entry.card === card)
        if (!found) throw new Error('You do not hold those cards.')
        return found.position
      })
      return playCards(
        table,
        actor,
        cards,
        positions,
        hand.map((entry) => entry.card),
      )
    }, true)
  }

  pass() {
    return this.run((table, actor) => passTurn(table, actor), true)
  }

  resume() {
    return this.run((table, actor) => resumeGame(table, actor), true)
  }

  endRoom() {
    return this.run((table, actor) => endRoom(table, actor), true)
  }

  dispose() {
    this.disposed = true
    if (this.timer) clearTimeout(this.timer)
    this.stop()
    this.stopPresence()
  }

  private refreshPresence(source: PresenceSource) {
    this.present.clear()
    for (const entry of source.get()) {
      if (
        entry.online &&
        entry.location?.area === 'game' &&
        entry.location.gameId === BIG_TWO_PLUGIN_ID
      ) {
        this.present.add(entry.uid)
      }
    }
  }

  private isPresent(uid: string) {
    if (!this.options.presence) return true
    if (uid === this.options.uid) return true
    return this.present.has(uid)
  }

  private receive(value: unknown) {
    try {
      const table = readTable(value)
      this.update({ table, loading: false, myHand: this.privateHand(table) })
      this.automate()
    } catch (error) {
      this.update({ loading: false, error: (error as Error).message })
    }
  }

  private privateHand(table: TableState | null): OwnCard[] | null {
    const game = table?.game
    if (!table || !game || game.phase === 'shuffle' || game.deck.length !== DECK_SIZE) return null
    const key = this.options.keys.get(this.options.tableId, game.no)
    return key ? readHand(table, this.options.uid, key) : null
  }

  private update(patch: Partial<TableView>) {
    if (this.disposed) return
    this.view = { ...this.view, ...patch }
    this.publish(this.view)
  }

  private actor(now: number): Actor {
    return { uid: this.options.uid, name: this.options.name, now }
  }

  private automate() {
    const table = this.view.table
    if (this.disposed || this.working > 0 || !table) return
    const now = this.options.now()
    if (this.handleDrops(table, now)) return
    if (table.pause) {
      this.handlePause(table.pause, now)
      return
    }
    if (!isActive(table) || !table.game) {
      this.scheduleDrop(now)
      return
    }
    const game = table.game
    if (game.phase === 'done') {
      this.handleDone(table, game, now)
      return
    }
    if (CRYPTO_PHASES.includes(game.phase)) {
      this.automateCrypto(table, this.actor(now), now)
      return
    }
    if (game.phase === 'play') this.automatePlay(table, now)
  }

  private handleDrops(table: TableState, now: number): boolean {
    const dropped = this.dropWatch.observe(now, seatedUids(table), (uid) => this.isPresent(uid))
    if (!isActive(table)) return false
    const missing = dropped.filter((uid) => !table.pause?.dropped.includes(uid))
    if (missing.length === 0) return false
    void this.run(
      (current, turn) =>
        missing.reduce(
          (state, uid) =>
            state.pause?.dropped.includes(uid) ? state : pauseGame(state, turn, uid, 'presence'),
          current,
        ),
      false,
    )
    return true
  }

  private handlePause(pause: NonNullable<TableState['pause']>, now: number) {
    if (now >= pause.resumeBy) {
      void this.run((current, turn) => endRoomOnTimeout(current, turn), false)
      return
    }
    const canResume =
      pause.cause === 'presence' &&
      pause.dropped.includes(this.options.uid) &&
      this.isPresent(this.options.uid)
    if (canResume) {
      void this.run((current, turn) => resumeGame(current, turn), false)
      return
    }
    this.schedule(this.nextDue(pause.resumeBy) ?? pause.resumeBy, now)
  }

  private handleDone(table: TableState, game: NonNullable<TableState['game']>, now: number) {
    if (table.hostUid === this.options.uid && startIssue(table, now) === null) {
      void this.run((current, turn) => startGame(current, turn), false)
      return
    }
    if (table.hostUid === this.options.uid && game.endedAt !== null) {
      const due = game.endedAt + TIMING.resultsMs
      this.schedule(this.nextDue(due) ?? due, now)
    }
    this.scheduleDrop(now)
  }

  private isMyTurn(game: NonNullable<TableState['game']>) {
    const index = game.toAct
    return index !== null && game.players[index]?.uid === this.options.uid
  }

  private automatePlay(table: TableState, now: number) {
    const game = table.game
    if (!game || game.phase !== 'play') return
    const idle = idlePlayer(table)
    if (idle) {
      void this.run((current, turn) => pauseGame(current, turn, idle, 'idle'), false)
      return
    }
    if (!this.isMyTurn(game)) {
      this.scheduleDrop(now)
      return
    }
    if (now < game.deadline) {
      this.schedule(this.nextDue(game.deadline) ?? game.deadline, now)
      return
    }
    this.autoMove(table, game)
  }

  private autoMove(table: TableState, game: NonNullable<TableState['game']>) {
    const key = this.options.keys.get(this.options.tableId, game.no)
    const hand = key ? readHand(table, this.options.uid, key) : null
    if (!hand) {
      this.update({
        error:
          'Your card key for this game is not on this device. The room will end when the reconnect time runs out.',
      })
      void this.run((current, turn) => pauseGame(current, turn, this.options.uid, 'idle'), false)
      return
    }
    void this.run((current, turn) => applyAutoMove(current, turn, hand), false)
  }

  private automateCrypto(table: TableState, actor: Actor, now: number) {
    const game = table.game
    if (!game) return
    if (now >= game.deadline) {
      void this.run((current, turn) => expireCrypto(current, turn), false)
      return
    }
    const step = pendingStep(table, this.options.uid)
    if (!step) {
      this.schedule(this.nextDue(game.deadline) ?? game.deadline, now)
      return
    }
    const reducer = this.cryptoReducer(game.no, step, actor)
    if (!reducer) {
      this.schedule(this.nextDue(game.deadline) ?? game.deadline, now)
      return
    }
    void this.run(reducer, false)
  }

  private cryptoReducer(no: number, step: CryptoStep, actor: Actor): Reducer | null {
    const { keys, tableId, random } = this.options
    if (step === 'shuffle') {
      const key = keys.ensure(tableId, no)
      const order = createPermutation(DECK_SIZE, random)
      return (table, turn) => shuffleDeck(table, turn, key, order)
    }
    const key = keys.get(tableId, no)
    if (!key) {
      this.update({
        error: 'Your card key for this game is not on this device. The game will be cancelled.',
      })
      return null
    }
    if (step === 'unlock') return (table, turn) => unlockCards(table, turn, key)
    if (step === 'reveal') return (table, turn) => revealKey(table, turn, key)
    return (table, turn) => {
      const hand = readHand(table, actor.uid, key)
      if (!hand) throw new Error('Your cards could not be unlocked on this device.')
      return declareDiamond3(
        table,
        turn,
        hand.some((entry) => entry.card === DIAMOND3),
      )
    }
  }

  private nextDue(turnDue: number): number {
    const dropDue = this.dropWatch.nextDue()
    return dropDue === null ? turnDue : Math.min(turnDue, dropDue)
  }

  private scheduleDrop(now: number) {
    const due = this.dropWatch.nextDue()
    if (due !== null) this.schedule(due, now)
  }

  private schedule(due: number, now: number) {
    if (this.disposed) return
    if (this.timer) clearTimeout(this.timer)
    const delay = Math.max(20, due - now)
    this.timer = setTimeout(() => {
      this.timer = null
      this.automate()
    }, delay)
  }

  private runWithKey(
    reducer: (table: TableState, actor: Actor, hand: OwnCard[]) => TableState,
    manual: boolean,
  ) {
    return this.run((table, actor) => {
      const game = table.game
      if (!game) throw new StaleActionError()
      const key = this.options.keys.get(this.options.tableId, game.no)
      if (!key) throw new Error('Your card key for this game is not on this device.')
      const hand = readHand(table, this.options.uid, key)
      if (!hand) throw new Error('Your cards could not be unlocked on this device.')
      return reducer(table, actor, hand)
    }, manual)
  }

  private async run(reducer: Reducer, manual: boolean): Promise<void> {
    if (this.working > 0 && !manual) return
    this.working += 1
    if (manual) this.update({ busy: true, error: '' })
    try {
      await this.room.transact((current, turn) => {
        const table = readTable(current)
        if (!table || !isActive(table)) throw new StaleActionError()
        const actor = { uid: this.options.uid, name: this.options.name, now: turn.now }
        return reducer(table, actor)
      })
    } catch (error) {
      if (!(error instanceof StaleActionError)) {
        if (!manual) this.pausedUntil = this.options.now() + 3_000
        this.update({ error: (error as Error).message })
      }
    } finally {
      this.working -= 1
      if (manual) this.update({ busy: false })
      const wait = this.pausedUntil - this.options.now()
      if (wait > 0) this.schedule(this.pausedUntil, this.options.now())
      else this.automate()
    }
  }
}

export { TableSession, initialTableView }
export type { PresenceEntry, PresenceSource, TableView }
