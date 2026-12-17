import type { Seat, TableState } from '@/plugins/games/big-two/model/table.dto.ts'
import type { TableView } from '@/plugins/games/big-two/session/table-session.service.ts'
import { CenterPile } from './CenterPile.tsx'
import { PauseBanner } from './PauseBanner.tsx'
import { Results } from './Results.tsx'
import {
  ControlsPanel,
  GamePhaseNotice,
  HandSection,
  SeatsPanel,
  WaitingHint,
} from './TablePanels.tsx'

interface GameTabProps {
  table: TableState
  view: TableView
  uid: string
  seat: Seat | null
  seatIndex: number
  host: boolean
  paused: boolean
  busy: boolean
  liveGame: boolean
  canEnd: boolean
  canLeaveNow: boolean
  startable: boolean
  issue: string | null
  clock: number
  coins: number | null | undefined
  sitAt: number | null
  topUp: boolean
  session: {
    current: {
      startGame(): Promise<void>
      endRoom(): Promise<void>
      resume(): Promise<void>
      play(cards: number[]): Promise<void>
      pass(): Promise<void>
    } | null
  }
  onResume(): void
  onPick(index: number): void
  onCancelPick(): void
  onSit(seatNumber: number, buyIn: number): void
  onStart(): void
  onEnd(): void
  onLeave(): void
  onOpenTopUp(): void
  onCloseTopUp(): void
  onTopUp(amount: number): void
}

const GameTab = (props: GameTabProps) => {
  const { table, view, uid, seat, seatIndex, paused, busy, clock } = props
  return (
    <>
      <PauseBanner
        table={table}
        clock={clock}
        uid={uid}
        busy={busy}
        onResume={() => props.onResume()}
      />
      <Results table={table} />
      <CenterPile table={table} clock={clock} />
      <SeatsPanel
        table={table}
        uid={uid}
        seatIndex={seatIndex}
        sitAt={props.sitAt}
        paused={paused}
        coins={props.coins}
        busy={busy}
        onPick={props.onPick}
        onCancelPick={props.onCancelPick}
        onSit={props.onSit}
      />
      <HandSection
        seat={seat}
        game={table.game}
        table={table}
        view={view}
        uid={uid}
        busy={busy}
        paused={paused}
        session={props.session}
      />
      <GamePhaseNotice table={table} seat={seat} game={table.game} />
      <ControlsPanel
        table={table}
        seat={seat}
        host={props.host}
        liveGame={props.liveGame}
        canEnd={props.canEnd}
        paused={paused}
        busy={busy}
        canLeaveNow={props.canLeaveNow}
        startable={props.startable}
        issue={props.issue}
        coins={props.coins}
        topUp={props.topUp}
        onStart={props.onStart}
        onEnd={props.onEnd}
        onLeave={props.onLeave}
        onOpenTopUp={props.onOpenTopUp}
        onCloseTopUp={props.onCloseTopUp}
        onTopUp={props.onTopUp}
      />
      <WaitingHint seat={seat} table={table} />
    </>
  )
}

export { GameTab }
export type { GameTabProps }
