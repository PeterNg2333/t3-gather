import {
  OFFICE_RADIO_MAX_QUEUE,
  OFFICE_RADIO_MAX_SENDER_CHARS,
  OFFICE_RADIO_MAX_SHOUT_CHARS,
  OFFICE_RADIO_MAX_TITLE_CHARS,
  OFFICE_RADIO_YOUTUBE_ID_PATTERN,
} from './constants.ts'
import { findPreset, nextPresetAfter, RADIO_PRESETS } from './radio.catalog.ts'
import type { RadioBoard, RadioTrack, TrackSource } from './radio.dto.ts'

interface ActorInput {
  uid: string
  displayName: string
  now: number
}

interface QueueTrackInput extends ActorInput {
  source: TrackSource
  ref: string
  title: string
}

const cleanName = (value: string): string => {
  const trimmed = value.replace(/\s+/g, ' ').trim()
  return (trimmed || 'Teammate').slice(0, OFFICE_RADIO_MAX_SENDER_CHARS)
}

const cleanText = (value: string, maxLength: number): string =>
  value.replace(/\s+/g, ' ').trim().slice(0, maxLength)

const defaultPresetTrack = (now = 0): RadioTrack => {
  const first = RADIO_PRESETS[0]!
  return {
    id: `preset-${first.id}`,
    source: 'preset',
    ref: first.id,
    title: first.title,
    pickedByUid: 'office-radio',
    pickedByName: 'Office Radio',
    addedAt: Math.max(0, Math.floor(now)),
  }
}

const emptyRadioBoard = (): RadioBoard => ({
  shout: null,
  nowPlaying: defaultPresetTrack(0),
  paused: false,
  queue: [],
  host: null,
  sequence: 0,
})

const normalizeRadioBoard = (board: RadioBoard | null | undefined): RadioBoard => {
  if (!board) return emptyRadioBoard()
  return {
    shout: board.shout ?? null,
    nowPlaying: board.nowPlaying ?? defaultPresetTrack(0),
    paused: Boolean(board.paused),
    queue: Array.isArray(board.queue) ? board.queue.slice(0, OFFICE_RADIO_MAX_QUEUE) : [],
    host: board.host ?? null,
    sequence: Number.isInteger(board.sequence) && board.sequence >= 0 ? board.sequence : 0,
  }
}

const nextId = (prefix: string, seq: number, now: number): string =>
  `${prefix}-${seq}-${Math.max(0, Math.floor(now)).toString(36)}`

const applyShout = (current: RadioBoard, text: string, actor: ActorInput): RadioBoard => {
  const cleaned = cleanText(text, OFFICE_RADIO_MAX_SHOUT_CHARS)
  if (!cleaned) {
    throw new Error('Write a short message before sending.')
  }
  const base = normalizeRadioBoard(current)
  const sequence = base.sequence + 1
  return {
    ...base,
    sequence,
    shout: {
      id: nextId('shout', sequence, actor.now),
      text: cleaned,
      senderUid: actor.uid,
      senderName: cleanName(actor.displayName),
      sentAt: Math.max(0, Math.floor(actor.now)),
    },
  }
}

const applyQueueTrack = (current: RadioBoard, input: QueueTrackInput): RadioBoard => {
  const base = normalizeRadioBoard(current)
  if (input.source === 'youtube' && !OFFICE_RADIO_YOUTUBE_ID_PATTERN.test(input.ref)) {
    throw new Error('Invalid YouTube video ID.')
  }
  const ref = input.source === 'preset' ? findPreset(input.ref).id : input.ref
  const fallbackTitle = input.source === 'preset' ? findPreset(ref).title : `YouTube · ${ref}`
  const title = cleanText(input.title, OFFICE_RADIO_MAX_TITLE_CHARS) || fallbackTitle
  const sequence = base.sequence + 1
  const track: RadioTrack = {
    id: nextId('track', sequence, input.now),
    source: input.source,
    ref,
    title,
    pickedByUid: input.uid,
    pickedByName: cleanName(input.displayName),
    addedAt: Math.max(0, Math.floor(input.now)),
  }
  const autoPresetActive =
    base.nowPlaying !== null &&
    base.nowPlaying.source === 'preset' &&
    base.nowPlaying.pickedByUid === 'office-radio' &&
    base.queue.length === 0
  if (!base.nowPlaying || autoPresetActive) {
    return {
      ...base,
      sequence,
      nowPlaying: track,
      paused: false,
    }
  }
  if (base.queue.length >= OFFICE_RADIO_MAX_QUEUE) {
    throw new Error(`Queue is full (${OFFICE_RADIO_MAX_QUEUE} songs max). Skip or wait a moment.`)
  }
  return {
    ...base,
    sequence,
    queue: [...base.queue, track],
  }
}

const applyAdvanceTrack = (current: RadioBoard, now: number): RadioBoard => {
  const base = normalizeRadioBoard(current)
  const sequence = base.sequence + 1
  if (base.queue.length > 0) {
    const [nextTrack, ...rest] = base.queue
    return {
      ...base,
      sequence,
      nowPlaying: nextTrack!,
      queue: rest,
      paused: false,
    }
  }
  const currentPresetId = base.nowPlaying?.source === 'preset' ? base.nowPlaying.ref : null
  const nextPreset = nextPresetAfter(currentPresetId)
  return {
    ...base,
    sequence,
    nowPlaying: {
      id: nextId('preset', sequence, now),
      source: 'preset',
      ref: nextPreset.id,
      title: nextPreset.title,
      pickedByUid: 'office-radio',
      pickedByName: 'Office Radio',
      addedAt: Math.max(0, Math.floor(now)),
    },
    paused: false,
  }
}

const applyTogglePause = (current: RadioBoard): RadioBoard => {
  const base = normalizeRadioBoard(current)
  return {
    ...base,
    sequence: base.sequence + 1,
    paused: !base.paused,
  }
}

const applyClaimHost = (current: RadioBoard, actor: ActorInput): RadioBoard => {
  const base = normalizeRadioBoard(current)
  return {
    ...base,
    sequence: base.sequence + 1,
    host: {
      uid: actor.uid,
      name: cleanName(actor.displayName),
      since: Math.max(0, Math.floor(actor.now)),
    },
  }
}

const applyReleaseHost = (current: RadioBoard, uid: string): RadioBoard => {
  const base = normalizeRadioBoard(current)
  if (base.host?.uid !== uid) return base
  return {
    ...base,
    sequence: base.sequence + 1,
    host: null,
  }
}

export {
  applyAdvanceTrack,
  applyClaimHost,
  applyQueueTrack,
  applyReleaseHost,
  applyShout,
  applyTogglePause,
  emptyRadioBoard,
  normalizeRadioBoard,
}
export type { ActorInput, QueueTrackInput }
