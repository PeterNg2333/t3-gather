import * as z from 'zod/mini'
import { OFFICE_RADIO_YOUTUBE_ID_PATTERN } from './constants.ts'

const MAX_STORED_SHOUT_CHARS = 160
const MAX_STORED_TITLE_CHARS = 80
const MAX_STORED_SENDER_CHARS = 80
const MAX_STORED_QUEUE_LENGTH = 10
const MAX_STORED_ID_CHARS = 64

type TrackSource = 'preset' | 'youtube'

interface RadioTrack {
  id: string
  source: TrackSource
  ref: string
  title: string
  pickedByUid: string
  pickedByName: string
  addedAt: number
}

interface RadioShout {
  id: string
  text: string
  senderUid: string
  senderName: string
  sentAt: number
}

interface RadioHost {
  uid: string
  name: string
  since: number
}

interface RadioBoard {
  shout: RadioShout | null
  nowPlaying: RadioTrack | null
  paused: boolean
  queue: RadioTrack[]
  host: RadioHost | null
  sequence: number
}

const nonEmptyId = z.string().check(z.minLength(1), z.maxLength(MAX_STORED_ID_CHARS))

const RadioTrackSchema: z.ZodMiniType<RadioTrack> = z
  .strictObject({
    id: nonEmptyId,
    source: z.enum(['preset', 'youtube']),
    ref: nonEmptyId,
    title: z.string().check(z.minLength(1), z.maxLength(MAX_STORED_TITLE_CHARS)),
    pickedByUid: nonEmptyId,
    pickedByName: z.string().check(z.minLength(1), z.maxLength(MAX_STORED_SENDER_CHARS)),
    addedAt: z.int().check(z.gte(0)),
  })
  .check(
    z.refine(
      (track) => track.source !== 'youtube' || OFFICE_RADIO_YOUTUBE_ID_PATTERN.test(track.ref),
      'Invalid YouTube video ID',
    ),
  )

const RadioShoutSchema: z.ZodMiniType<RadioShout> = z.strictObject({
  id: nonEmptyId,
  text: z.string().check(z.minLength(1), z.maxLength(MAX_STORED_SHOUT_CHARS)),
  senderUid: nonEmptyId,
  senderName: z.string().check(z.minLength(1), z.maxLength(MAX_STORED_SENDER_CHARS)),
  sentAt: z.int().check(z.gte(0)),
})

const RadioHostSchema: z.ZodMiniType<RadioHost> = z.strictObject({
  uid: nonEmptyId,
  name: z.string().check(z.minLength(1), z.maxLength(MAX_STORED_SENDER_CHARS)),
  since: z.int().check(z.gte(0)),
})

const RadioBoardSchema: z.ZodMiniType<RadioBoard> = z.strictObject({
  shout: z.nullable(RadioShoutSchema),
  nowPlaying: z.nullable(RadioTrackSchema),
  paused: z.boolean(),
  queue: z.array(RadioTrackSchema).check(z.maxLength(MAX_STORED_QUEUE_LENGTH)),
  host: z.nullable(RadioHostSchema),
  sequence: z.int().check(z.gte(0)),
})

export { RadioBoardSchema, RadioHostSchema, RadioShoutSchema, RadioTrackSchema }
export type { RadioBoard, RadioHost, RadioShout, RadioTrack, TrackSource }
