const OFFICE_RADIO_GAME_ID = 'office-radio'
const OFFICE_RADIO_ROOM_ID = 'main'
const OFFICE_RADIO_MAX_SHOUT_CHARS = 160
const OFFICE_RADIO_MAX_TITLE_CHARS = 80
const OFFICE_RADIO_MAX_SENDER_CHARS = 80
const OFFICE_RADIO_MAX_QUEUE = 10
const OFFICE_RADIO_MAX_VOLUME = 100
const OFFICE_RADIO_DEFAULT_VOLUME = 65
const OFFICE_RADIO_AUTO_HOST_KEY = 'gather:office-radio:tv-mode:v1'
const OFFICE_RADIO_SKY_KEY = 'gather:office-radio:sky:v1'
const OFFICE_RADIO_YOUTUBE_ORIGIN = 'https://www.youtube-nocookie.com'
const OFFICE_RADIO_YOUTUBE_ID_PATTERN = /^[A-Za-z0-9_-]{11}$/

interface QuickStamp {
  readonly id: string
  readonly label: string
  readonly text: string
}

const QUICK_STAMPS: readonly QuickStamp[] = [
  { id: 'tea', label: '🧋 Tea time', text: 'Bubble tea arrived at the pantry! 🧋' },
  { id: 'lunch', label: '🍱 Lunch', text: 'Lunch is ready at the kitchen! 🍱' },
  { id: 'shipped', label: '🚀 Shipped', text: 'Build is green and shipped! 🚀' },
  { id: 'standup', label: '👋 Standup', text: 'Standup starts in 2 minutes! 👋' },
]

export {
  OFFICE_RADIO_AUTO_HOST_KEY,
  OFFICE_RADIO_DEFAULT_VOLUME,
  OFFICE_RADIO_GAME_ID,
  OFFICE_RADIO_MAX_QUEUE,
  OFFICE_RADIO_MAX_SENDER_CHARS,
  OFFICE_RADIO_MAX_SHOUT_CHARS,
  OFFICE_RADIO_MAX_TITLE_CHARS,
  OFFICE_RADIO_MAX_VOLUME,
  OFFICE_RADIO_ROOM_ID,
  OFFICE_RADIO_SKY_KEY,
  OFFICE_RADIO_YOUTUBE_ID_PATTERN,
  OFFICE_RADIO_YOUTUBE_ORIGIN,
  QUICK_STAMPS,
}
export type { QuickStamp }
