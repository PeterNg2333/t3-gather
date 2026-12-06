import { DATA_VALUES } from '@/shared/constants.ts'

const CHAT_PLUGIN_ID = 'chat'

const CHAT_CONFIG = {
  generalId: DATA_VALUES.teamConversationId,
  generalTitle: 'general',
  sidebarOrder: 10,
  feedLimit: 50,
  previewMaxLength: 140,
  messageMaxLength: DATA_VALUES.messageMaxLength,
} as const

export { CHAT_CONFIG, CHAT_PLUGIN_ID }
