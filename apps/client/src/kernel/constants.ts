import { SHARED_PATTERNS } from '@/shared/constants.ts'

const KERNEL_HOST_CONFIG = {
  defaultSkinId: 'default',
  roomIdPattern: SHARED_PATTERNS.roomId,
  ownedEvents: new Set<string>(['ui:toast', 'skin:changed', 'game:launch', 'game:exit']),
} as const

const FEED_SYNC = {
  hiddenGraceMs: 60_000,
} as const

export { FEED_SYNC, KERNEL_HOST_CONFIG }
