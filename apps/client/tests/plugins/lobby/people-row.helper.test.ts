import { describe, expect, test } from 'vitest'
import type { Teammate } from '@/kernel/sdk.ts'
import { computeVisibleActionCount, formatMemberStatus } from '@/plugins/lobby/people-row.helper.ts'

const makeTeammate = (overrides: Partial<Teammate> = {}): Teammate => ({
  uid: 'u1',
  displayName: 'Avril Lau',
  avatar: { presetId: 'default' },
  online: true,
  location: { area: 'lobby' },
  isSelf: false,
  ...overrides,
})

describe('people row layout helper', () => {
  test('handles zero actions and unmeasured row widths safely', () => {
    expect(
      computeVisibleActionCount({
        rowWidth: 400,
        totalActions: 0,
        hasAvatar: false,
        hasT3Badge: false,
      }),
    ).toBe(0)
    expect(
      computeVisibleActionCount({
        rowWidth: 0,
        totalActions: 3,
        hasAvatar: false,
        hasT3Badge: false,
      }),
    ).toBe(3)
    expect(
      computeVisibleActionCount({
        rowWidth: -10,
        totalActions: 3,
        hasAvatar: false,
        hasT3Badge: false,
      }),
    ).toBe(3)
  })

  test('shows all actions inline when row width has enough space', () => {
    expect(
      computeVisibleActionCount({
        rowWidth: 408,
        totalActions: 3,
        hasAvatar: true,
        hasT3Badge: true,
      }),
    ).toBe(3)
    expect(
      computeVisibleActionCount({
        rowWidth: 334,
        totalActions: 3,
        hasAvatar: false,
        hasT3Badge: false,
      }),
    ).toBe(3)
  })

  test('collapses actions into overflow progressively as space shrinks', () => {
    expect(
      computeVisibleActionCount({
        rowWidth: 260,
        totalActions: 3,
        hasAvatar: false,
        hasT3Badge: false,
      }),
    ).toBe(1)
    expect(
      computeVisibleActionCount({
        rowWidth: 210,
        totalActions: 3,
        hasAvatar: false,
        hasT3Badge: false,
      }),
    ).toBe(0)
  })

  test('reserves extra left space when avatar or T3 badge is present', () => {
    const plain = computeVisibleActionCount({
      rowWidth: 310,
      totalActions: 3,
      hasAvatar: false,
      hasT3Badge: false,
    })
    const decorated = computeVisibleActionCount({
      rowWidth: 310,
      totalActions: 3,
      hasAvatar: true,
      hasT3Badge: true,
    })
    expect(plain).toBe(3)
    expect(decorated).toBeLessThan(plain)
  })

  test('formats teammate status tooltips for offline, office, and in-game states', () => {
    expect(formatMemberStatus(makeTeammate({ online: false }))).toBe('Offline')
    expect(formatMemberStatus(makeTeammate({ online: true }))).toBe('In the office')
    expect(
      formatMemberStatus(
        makeTeammate({
          online: true,
          location: { area: 'game', gameId: 'qq-farm', roomId: 'team-farm' },
        }),
        'QQ Farm',
      ),
    ).toBe('Playing QQ Farm')
    expect(
      formatMemberStatus(
        makeTeammate({
          online: true,
          location: { area: 'game', gameId: 'qq-farm', roomId: 'team-farm' },
        }),
      ),
    ).toBe('Playing qq-farm')
  })
})
