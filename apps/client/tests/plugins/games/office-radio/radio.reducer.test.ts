import { describe, expect, it } from 'vitest'
import {
  OFFICE_RADIO_MAX_QUEUE,
  OFFICE_RADIO_MAX_SHOUT_CHARS,
} from '@/plugins/games/office-radio/constants.ts'
import { RadioBoardSchema } from '@/plugins/games/office-radio/radio.dto.ts'
import {
  applyAdvanceTrack,
  applyClaimHost,
  applyQueueTrack,
  applyReleaseHost,
  applyShout,
  applyTogglePause,
  emptyRadioBoard,
  normalizeRadioBoard,
} from '@/plugins/games/office-radio/radio.reducer.ts'

const alice = { uid: 'uid-alice', displayName: 'Alice', now: 1_700_000_000_000 }
const bob = { uid: 'uid-bob', displayName: 'Bob', now: 1_700_000_005_000 }

describe('office-radio deterministic reducer', () => {
  it('initializes safe defaults for empty or missing saves', () => {
    const board = normalizeRadioBoard(null)
    expect(board.nowPlaying?.source).toBe('preset')
    expect(board.queue).toEqual([])
    expect(board.shout).toBeNull()
    expect(RadioBoardSchema.safeParse(board).success).toBe(true)
  })

  it('records shouts deterministically and enforces non-empty and max length bounds', () => {
    const start = emptyRadioBoard()
    expect(() => applyShout(start, '   ', alice)).toThrow()

    const longText = 'x'.repeat(OFFICE_RADIO_MAX_SHOUT_CHARS + 40)
    const next = applyShout(start, longText, alice)
    expect(next.shout?.text).toHaveLength(OFFICE_RADIO_MAX_SHOUT_CHARS)
    expect(next.shout?.senderName).toBe('Alice')
    expect(next.shout?.sentAt).toBe(alice.now)
    expect(RadioBoardSchema.safeParse(next).success).toBe(true)
  })

  it('replaces auto preset immediately, queues later songs, and enforces queue cap', () => {
    let board = emptyRadioBoard()
    board = applyQueueTrack(board, {
      ...alice,
      source: 'youtube',
      ref: 'jfKfPfyJRdk',
      title: 'Lo-Fi Girl',
    })
    expect(board.nowPlaying?.ref).toBe('jfKfPfyJRdk')
    expect(board.queue).toHaveLength(0)

    for (let idx = 0; idx < OFFICE_RADIO_MAX_QUEUE; idx += 1) {
      board = applyQueueTrack(board, {
        ...bob,
        now: bob.now + idx,
        source: 'preset',
        ref: 'ghibli-piano',
        title: `Track ${idx}`,
      })
    }
    expect(board.queue).toHaveLength(OFFICE_RADIO_MAX_QUEUE)
    expect(() =>
      applyQueueTrack(board, {
        ...bob,
        source: 'preset',
        ref: 'rainy-jazz',
        title: 'Overflow Track',
      }),
    ).toThrow(/Queue is full/)
  })

  it('rejects invalid YouTube IDs in the reducer and schema', () => {
    const start = emptyRadioBoard()
    expect(() =>
      applyQueueTrack(start, {
        ...alice,
        source: 'youtube',
        ref: 'bad-id',
        title: 'Invalid',
      }),
    ).toThrow(/Invalid YouTube video ID/)
  })

  it('advances through queued tracks and cycles built-in presets when queue empties', () => {
    let board = applyQueueTrack(emptyRadioBoard(), {
      ...alice,
      source: 'youtube',
      ref: 'jfKfPfyJRdk',
      title: 'First YT',
    })
    board = applyQueueTrack(board, {
      ...bob,
      source: 'youtube',
      ref: '5qap5aO4i9A',
      title: 'Second YT',
    })
    board = applyAdvanceTrack(board, alice.now + 1000)
    expect(board.nowPlaying?.ref).toBe('5qap5aO4i9A')
    expect(board.queue).toHaveLength(0)

    board = applyAdvanceTrack(board, alice.now + 2000)
    expect(board.nowPlaying?.source).toBe('preset')
    expect(board.paused).toBe(false)
  })

  it('toggles pause and claims or releases kiosk host ownership cleanly', () => {
    let board = applyTogglePause(emptyRadioBoard())
    expect(board.paused).toBe(true)

    board = applyClaimHost(board, alice)
    expect(board.host?.uid).toBe('uid-alice')

    board = applyReleaseHost(board, 'uid-bob')
    expect(board.host?.uid).toBe('uid-alice')

    board = applyReleaseHost(board, 'uid-alice')
    expect(board.host).toBeNull()
  })
})
