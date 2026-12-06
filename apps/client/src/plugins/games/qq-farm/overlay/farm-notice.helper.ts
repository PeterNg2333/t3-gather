import type { FarmLocale } from '@/plugins/games/qq-farm/model/locale.helper.ts'
import { feedbackText, localizeFarmMessage } from '@/plugins/games/qq-farm/model/feedback.helper.ts'
import type { Notice } from './farm-overlay.hooks.ts'

const farmNoticeText = (locale: FarmLocale, notice: Notice | null): string | null => {
  if (!notice) return null
  if (notice.action && notice.result) return feedbackText(locale, notice.action, notice.result)
  if (locale === 'tc' && /[\u3400-\u9fff]/.test(notice.message)) return notice.message
  return localizeFarmMessage(locale, notice.message)
}

export { farmNoticeText }
