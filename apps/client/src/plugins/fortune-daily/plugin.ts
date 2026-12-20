import { defineFeature } from '@/kernel/sdk.ts'

const promptKey = (uid: string): string => `gather:fortune-daily:v1:${uid}`

const HONG_KONG_UTC_OFFSET_MS = 8 * 60 * 60 * 1000

const fortuneDayText = (now: number): string =>
  new Date(Math.max(0, now) + HONG_KONG_UTC_OFFSET_MS).toISOString().slice(0, 10)

const readPromptDay = (uid: string): string | null => {
  try {
    const raw = window.localStorage.getItem(promptKey(uid))
    if (!raw) return null
    const parsed = JSON.parse(raw) as { utcDay?: unknown }
    return typeof parsed.utcDay === 'string' ? parsed.utcDay : null
  } catch {
    return null
  }
}

const writePromptDay = (uid: string, day: string): void => {
  try {
    window.localStorage.setItem(promptKey(uid), JSON.stringify({ utcDay: day }))
  } catch {
    return
  }
}

const fortuneDailyFeature = defineFeature({
  kind: 'feature',
  id: 'fortune-daily',
  setup: (ctx) => {
    let activeUid: string | null = null
    let prompted = false

    const openToday = () => {
      const session = ctx.session.get()
      if (!session) return
      const uid = session.me.uid
      if (uid !== activeUid) {
        activeUid = uid
        prompted = false
      }
      if (prompted) return
      const today = fortuneDayText(Date.now())
      if (readPromptDay(uid) === today) {
        prompted = true
        return
      }
      prompted = true
      writePromptDay(uid, today)
      ctx.host.toast('🎋 記得到大廳「求籤」入口抽今日的籤！', { tone: 'info' })
    }

    const stopSession = ctx.session.subscribe(openToday)
    const stopHost = ctx.host.subscribe(openToday)
    openToday()

    return () => {
      stopSession()
      stopHost()
    }
  },
})

export default fortuneDailyFeature
