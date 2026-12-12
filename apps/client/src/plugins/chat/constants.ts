import { DATA_VALUES } from '@/shared/constants.ts'

const CHAT_PLUGIN_ID = 'chat'

const CHAT_CONFIG = {
  generalId: DATA_VALUES.teamConversationId,
  generalTitle: 'general',
  sidebarOrder: 10,
  feedLimit: 50,
  previewMaxLength: 140,
  messageMaxLength: DATA_VALUES.messageMaxLength,
  commandPromptMax: 280,
  firstEffectSlotKey: 5,
  t3LinkSidebarId: 't3-link',
} as const

export { CHAT_CONFIG, CHAT_PLUGIN_ID }
