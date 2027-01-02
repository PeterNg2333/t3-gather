import { createElement, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { endRoom, openTable, sitDown } from '@/plugins/games/big-two/model/table.reducer.ts'
import type { TableState } from '@/plugins/games/big-two/model/table.dto.ts'
import { initialOf } from '@/plugins/games/big-two/view/big-two-view.helper.ts'
import { Lobby } from '@/plugins/games/big-two/view/Lobby.tsx'
import { OpenRoomForm } from '@/plugins/games/big-two/view/OpenRoomForm.tsx'
import { EndedNotice } from '@/plugins/games/big-two/view/TableChrome.tsx'
import { actor } from './big-two.fixture.ts'

const noop = () => undefined

const openRoom = (name = 'Lunch table') =>
  sitDown(
    openTable(null, { name, pointValue: 10 }, actor('alice')),
    { seat: 0, buyIn: 520 },
    actor('alice'),
  )

const lobby = (
  tables: (TableState | null)[],
  props: { uid?: string; coins?: number | null; error?: string; slotError?: string } = {},
) =>
  renderToStaticMarkup(
    createElement(Lobby, {
      uid: props.uid ?? 'alice',
      defaultName: "Alice's table",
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
      onCollect: noop,
    }),
  )

const form = (coins: number | null | undefined) =>
  createElement(OpenRoomForm, {
    defaultName: "Alice's table",
    coins,
    busy: false,
    onOpen: noop,
    onCancel: noop,
  })

const buttonsIn = (html: string) => html.match(/<button[^>]*>/g) ?? []

const expectStyledButtons = (html: string) => {
  const buttons = buttonsIn(html)
  expect(buttons.length).toBeGreaterThan(0)
  for (const button of buttons) expect(button).toContain('big-two-pill')
}

describe('big two screens before the table', () => {
  it('draws every button with the table button style on the felt surface', () => {
    const screens: ReactElement[] = [form(1_000), form(null), form(undefined)]
    for (const screen of screens) expectStyledButtons(renderToStaticMarkup(screen))
    const ended = renderToStaticMarkup(createElement(EndedNotice, { onBack: noop }))
    expectStyledButtons(ended)
    expect(ended).toContain('big-two-felt')
    const list = lobby([openRoom(), endRoom(openRoom(), actor('alice')), null])
    expectStyledButtons(list)
    expect(list).toContain('big-two-felt')
  })

  it('numbers empty tables and marks only open tables as open', () => {
    const html = lobby([openRoom(), null, null])
    expect(html.match(/data-open="true"/g)).toHaveLength(1)
    expect(html.match(/data-open="false"/g)).toHaveLength(2)
    expect(html).toContain('2 號枱')
    expect(html).toContain('3 號枱')
    expect(html).not.toContain('1 號枱')
  })

  it('offers the way back to a seated player and a look to everyone else', () => {
    expect(lobby([openRoom()])).toContain('返回牌枱（520 金幣）')
    expect(lobby([openRoom()], { uid: 'bob' })).toContain('睇枱或者坐低')
  })

  it('keeps the ended table name and lets only the owner collect the coins', () => {
    const ended = endRoom(openRoom('Old table'), actor('alice'))
    const mine = lobby([ended])
    expect(mine).toContain('Old table')
    expect(mine).toContain('已散枱')
    expect(mine).toContain('收返 520 金幣')
    expect(lobby([ended], { uid: 'bob' })).not.toContain('收返')
  })

  it('shows errors and hides the actions of a table that failed to load', () => {
    const html = lobby([null], { error: 'Room is busy.', slotError: 'Cannot read table.' })
    expect(html).toContain('Room is busy.')
    expect(html).toContain('Cannot read table.')
    expect(html).not.toContain('開枱</button>')
  })

  it('offers the high point values and shows the highest stake on the table tile', () => {
    const html = renderToStaticMarkup(form(1_000))
    for (const preset of ['1,000', '5,000', '10,000']) expect(html).toContain(`>${preset}</button>`)
    const table = openTable(null, { name: 'High', pointValue: 10_000 }, actor('alice'))
    expect(lobby([table])).toContain('每分 10,000 金幣 · 買入 520,000–5,200,000 金幣')
    expect(lobby([table], { coins: 1_234_567 })).toContain('農場金幣：1,234,567 🪙')
  })

  it('tells a player without a farm what to do and blocks the buy-in', () => {
    expect(lobby([null], { coins: null })).toContain('請先開一次農場攞起始金幣，再返嚟。')
    const submit = (coins: number | null) =>
      buttonsIn(renderToStaticMarkup(form(coins))).find((button) => button.includes('submit'))
    expect(submit(null)).toContain('disabled')
    expect(submit(0)).toContain('disabled')
    expect(submit(519)).toContain('disabled')
    expect(submit(520)).not.toContain('disabled')
  })
})

describe('initialOf', () => {
  it('uses the first visible character and handles blank names', () => {
    expect(initialOf('  bob')).toBe('B')
    expect(initialOf('😀 table')).toBe('😀')
    expect(initialOf('   ')).toBe('?')
  })
})
