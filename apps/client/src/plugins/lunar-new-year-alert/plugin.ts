import { defineFeature } from '@/kernel/sdk.ts'

const FESTIVAL_BOARD_DOC_ID = 'lunar-festival__festival__parts'

interface PacketSummary {
  id: string
  senderUid: string
  senderName: string
  totalAmount: number
  greeting: string
}

interface DrawSummary {
  id: string
  name: string
  tierId: string
  payout: number
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

const readPackets = (state: unknown): PacketSummary[] => {
  if (!isRecord(state) || !Array.isArray(state.redPackets)) return []
  const items: PacketSummary[] = []
  for (const raw of state.redPackets) {
    if (
      isRecord(raw) &&
      typeof raw.id === 'string' &&
      typeof raw.senderUid === 'string' &&
      typeof raw.senderName === 'string' &&
      typeof raw.totalAmount === 'number' &&
      typeof raw.greeting === 'string'
    ) {
      items.push({
        id: raw.id,
        senderUid: raw.senderUid,
        senderName: raw.senderName,
        totalAmount: raw.totalAmount,
        greeting: raw.greeting,
      })
    }
  }
  return items
}

const readDraws = (state: unknown): DrawSummary[] => {
  if (!isRecord(state) || !Array.isArray(state.recentDraws)) return []
  const items: DrawSummary[] = []
  for (const raw of state.recentDraws) {
    if (
      isRecord(raw) &&
      typeof raw.id === 'string' &&
      typeof raw.name === 'string' &&
      typeof raw.tierId === 'string' &&
      typeof raw.payout === 'number'
    ) {
      items.push({
        id: raw.id,
        name: raw.name,
        tierId: raw.tierId,
        payout: raw.payout,
      })
    }
  }
  return items
}

const lunarNewYearAlertFeature = defineFeature({
  kind: 'feature',
  id: 'lunar-new-year-alert',
  setup: (ctx) => {
    let stopWatch: () => void = () => {}
    let activeUid: string | null = null

    const follow = () => {
      const session = ctx.session.get()
      const uid = session?.me.uid ?? null
      if (uid === activeUid) return
      stopWatch()
      stopWatch = () => {}
      activeUid = uid
      if (!session) return

      let initialized = false
      const seenPackets = new Set<string>()
      const seenDraws = new Set<string>()

      stopWatch = session.data.watchDoc(
        { collection: 'gameRooms', id: FESTIVAL_BOARD_DOC_ID },
        (doc) => {
          const packets = readPackets(doc?.state)
          const draws = readDraws(doc?.state)
          if (!initialized) {
            initialized = true
            packets.forEach((packet) => seenPackets.add(packet.id))
            draws.forEach((draw) => seenDraws.add(draw.id))
            return
          }
          for (const packet of packets) {
            if (seenPackets.has(packet.id)) continue
            seenPackets.add(packet.id)
            if (packet.senderUid !== session.me.uid) {
              ctx.host.toast(
                `🧧 ${packet.senderName} 派咗 ${packet.totalAmount.toLocaleString()} 金幣紅包：「${packet.greeting}」快去新春會場搶！`,
                { tone: 'info' },
              )
            }
          }
          for (const draw of draws) {
            if (seenDraws.has(draw.id)) continue
            seenDraws.add(draw.id)
            if (draw.tierId === 'jackpot' || draw.tierId === 'first') {
              ctx.host.toast(
                `🎊 恭喜 ${draw.name} 喺新春抽獎中咗 ${draw.payout.toLocaleString()} 金幣大獎！`,
                { tone: 'info' },
              )
            }
          }
        },
        () => undefined,
      )
    }

    const stopSession = ctx.session.subscribe(follow)
    follow()

    return () => {
      stopSession()
      stopWatch()
    }
  },
})

export default lunarNewYearAlertFeature
