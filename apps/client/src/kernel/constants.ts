import type { KernelEvents } from '@/shared/types.ts'

const DEFAULT_SKIN_ID = 'default'
const ROOM_ID_PATTERN = /^[A-Za-z0-9-]{1,64}$/
const TOAST_MAX_LENGTH = 200
const TOAST_DEFAULT_DURATION_MS = 4000
const TOAST_MIN_DURATION_MS = 1000
const TOAST_MAX_DURATION_MS = 10_000
const TOAST_RATE_LIMIT_COUNT = 3
const TOAST_RATE_LIMIT_WINDOW_MS = 5000

const KERNEL_OWNED_EVENTS: ReadonlySet<keyof KernelEvents> = new Set([
  'ui:toast',
  'skin:changed',
  'game:launch',
  'game:exit',
])

export {
  DEFAULT_SKIN_ID,
  KERNEL_OWNED_EVENTS,
  ROOM_ID_PATTERN,
  TOAST_DEFAULT_DURATION_MS,
  TOAST_MAX_DURATION_MS,
  TOAST_MAX_LENGTH,
  TOAST_MIN_DURATION_MS,
  TOAST_RATE_LIMIT_COUNT,
  TOAST_RATE_LIMIT_WINDOW_MS,
}
