import type { Teammate } from '@/kernel/sdk.ts'

const PEOPLE_ROW_METRICS = {
  actionButtonWidth: 32,
  rowHorizontalChrome: 32,
  minNameWidth: 148,
  avatarWidth: 32,
  t3BadgeWidth: 28,
  crownBadgeWidth: 22,
  deskSignBadgeWidth: 64,
} as const

interface ActionBudgetInput {
  rowWidth: number
  totalActions: number
  hasAvatar: boolean
  hasT3Badge: boolean
  hasCrown?: boolean
  hasDeskSign?: boolean
}

const computeVisibleActionCount = ({
  rowWidth,
  totalActions,
  hasAvatar,
  hasT3Badge,
  hasCrown = false,
  hasDeskSign = false,
}: ActionBudgetInput): number => {
  if (totalActions <= 0) return 0
  if (rowWidth <= 0) return totalActions
  const reservedLeft =
    PEOPLE_ROW_METRICS.rowHorizontalChrome +
    PEOPLE_ROW_METRICS.minNameWidth +
    (hasAvatar ? PEOPLE_ROW_METRICS.avatarWidth : 0) +
    (hasT3Badge ? PEOPLE_ROW_METRICS.t3BadgeWidth : 0) +
    (hasCrown ? PEOPLE_ROW_METRICS.crownBadgeWidth : 0) +
    (hasDeskSign ? PEOPLE_ROW_METRICS.deskSignBadgeWidth : 0)
  const available = rowWidth - reservedLeft
  if (totalActions * PEOPLE_ROW_METRICS.actionButtonWidth <= available) {
    return totalActions
  }
  const inlineSlots = Math.floor(
    (available - PEOPLE_ROW_METRICS.actionButtonWidth) / PEOPLE_ROW_METRICS.actionButtonWidth,
  )
  return Math.max(0, Math.min(totalActions - 1, inlineSlots))
}

const formatMemberStatus = (member: Teammate, gameName?: string): string => {
  if (!member.online) return 'Offline'
  if (member.location?.area === 'game') {
    return `Playing ${gameName ?? member.location.gameId}`
  }
  return 'In the office'
}

export { PEOPLE_ROW_METRICS, computeVisibleActionCount, formatMemberStatus }
export type { ActionBudgetInput }
