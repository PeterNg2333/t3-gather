import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { TableState } from '@/plugins/games/texas-holdem/model/table.dto.ts'
import { ActionBar } from '@/plugins/games/texas-holdem/view/ActionBar.tsx'
import { Lobby } from '@/plugins/games/texas-holdem/view/Lobby.tsx'
import { OpenTableForm } from '@/plugins/games/texas-holdem/view/OpenTableForm.tsx'
import { PokerTable } from '@/plugins/games/texas-holdem/view/PokerTable.tsx'
import { TableControls } from '@/plugins/games/texas-holdem/view/TableControls.tsx'
import { initialOf, type MyTurn } from '@/plugins/games/texas-holdem/view/table-view.helper.ts'
import {
  KeyRing,
  REAL_CRYPTO_BUDGET,
  dealHand,
  seatedTable,
  seededRandom,
} from './holdem.fixture.ts'

const noop = () => undefined

const lobby = (
  tables: (TableState | null)[],
  props: { uid?: string; coins?: number | null; error?: string; slotError?: string } = {},
) =>
  renderToStaticMarkup(
    createElement(Lobby, {
      uid: props.uid ?? 'a',
      defaultName: "A's table",
      slots: tables.map((table, index) => ({
        id: `table-${index + 1}`,
        table,
        error: props.slotError ?? '',
      })),
      coins: props.coins === undefined ? 1_000 : props.coins,
      busy: false,
      error: props.error ?? '',
      onOpen: noop,
      onEnter: noop,
    }),
  )

const form = (coins: number | null | undefined) =>
  renderToStaticMarkup(
    createElement(OpenTableForm, {
      defaultName: "A's table",
      coins,
      busy: false,
      onOpen: noop,
      onCancel: noop,
    }),
  )

const actionBar = (turn: Partial<MyTurn>) =>
  renderToStaticMarkup(
    createElement(ActionBar, {
      turn: { canCheck: false, callAmount: 60, minTo: 120, maxTo: 910, canRaise: true, ...turn },
      busy: false,
      seconds: 45,
      onAct: noop,
    }),
  )

const controls = (table: TableState) =>
  renderToStaticMarkup(
    createElement(TableControls, {
      table,
      uid: 'a',
      busy: false,
      canDeal: true,
      canLeave: true,
      session: null,
      onLeave: noop,
    }),
  )

const pokerTable = (table: TableState, uid: string, myCards: number[] | null, canSit = false) =>
  renderToStaticMarkup(createElement(PokerTable, { table, uid, myCards, canSit, onSit: noop }))

const buttonsIn = (html: string) => html.match(/<button[^>]*>/g) ?? []

const countOf = (html: string, text: string) => html.split(text).length - 1

describe('texas holdem look', () => {
  it('draws every button on every screen with the pill style', () => {
    const table = seatedTable({ a: 500, b: 500 })
    const screens = [
      lobby([table, null]),
      form(1_000),
      form(null),
      actionBar({}),
      actionBar({ canCheck: true, canRaise: false }),
      controls(table),
      controls({ ...table, running: true }),
      pokerTable(table, 'z', null, true),
    ]
    for (const html of screens) {
      const buttons = buttonsIn(html)
      expect(buttons.length).toBeGreaterThan(0)
      for (const button of buttons) expect(button).toContain('holdem-pill')
    }
  })

  it('numbers empty tables and marks only tables with players as open', () => {
    const html = lobby([seatedTable({ a: 500 }), null, null])
    expect(countOf(html, 'data-open="true"')).toBe(1)
    expect(countOf(html, 'data-open="false"')).toBe(2)
    expect(html).toContain('Table 2')
    expect(html).toContain('Return (500 chips)')
    expect(lobby([seatedTable({ a: 500 })], { uid: 'z' })).toContain('Watch or join')
  })

  it('shows errors and hides the actions of a table that failed to load', () => {
    const html = lobby([null], { error: 'Room is busy.', slotError: 'Cannot read table.' })
    expect(html).toContain('Room is busy.')
    expect(html).toContain('Cannot read table.')
    expect(buttonsIn(html)).toHaveLength(0)
  })

  it('blocks the buy-in below the minimum and without a farm', () => {
    expect(lobby([null], { coins: null })).toContain('Open the Farm once')
    const submit = (coins: number | null) =>
      buttonsIn(form(coins)).find((button) => button.includes('submit'))
    expect(submit(null)).toContain('disabled')
    expect(submit(0)).toContain('disabled')
    expect(submit(199)).toContain('disabled')
    expect(submit(200)).not.toContain('disabled')
  })

  it('offers check or call, and hides raise buttons when a raise is not possible', () => {
    expect(actionBar({})).toContain('Call 60')
    expect(actionBar({})).toContain('All in (910)')
    const checkOnly = actionBar({ canCheck: true, canRaise: false })
    expect(checkOnly).toContain('Check')
    expect(checkOnly).not.toContain('Call')
    expect(checkOnly).not.toContain('All in')
  })
})

describe('texas holdem seats', REAL_CRYPTO_BUDGET, () => {
  it('shows initials before a hand and keeps other hands hidden during a hand', () => {
    const waiting = seatedTable({ a: 500, b: 500 })
    expect(countOf(pokerTable(waiting, 'a', null), 'Hidden card')).toBe(0)
    expect(countOf(pokerTable(waiting, 'a', null), 'holdem-avatar-empty')).toBe(6)
    const random = seededRandom(41)
    const dealt = dealHand(waiting, new KeyRing(random), random)
    const mine = pokerTable(dealt, 'a', [0, 1])
    expect(countOf(mine, 'Hidden card')).toBe(2)
    expect(mine.match(/aria-label="[^"]+ of [a-z]+"/g)).toHaveLength(2)
    expect(countOf(pokerTable(dealt, 'z', null), 'Hidden card')).toBe(4)
  })
})

describe('initialOf', () => {
  it('uses the first visible character and handles blank names', () => {
    expect(initialOf('  bob')).toBe('B')
    expect(initialOf('😀 table')).toBe('😀')
    expect(initialOf('   ')).toBe('?')
  })
})
