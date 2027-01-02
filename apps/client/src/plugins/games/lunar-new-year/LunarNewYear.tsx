import { useState } from 'react'
import type { FestivalRuntime } from './model/festival.sync.ts'
import { useFestival } from './view/festival.hook.ts'
import { LotteryTab } from './view/LotteryTab.tsx'
import { RedPacketTab } from './view/RedPacketTab.tsx'
import './lunar-new-year.css'

type FestivalTab = 'lottery' | 'red-packet'

const formatWalletLabel = (coins: number | null | undefined): string => {
  if (coins === undefined) return '…'
  return coins === null ? '未開農場' : coins.toLocaleString()
}

const LunarNewYear = (runtime: FestivalRuntime) => {
  const [tab, setTab] = useState<FestivalTab>('lottery')
  const festival = useFestival(runtime)
  const openPackets = festival.board.redPackets.filter(
    (packet) => !packet.reclaimed && packet.remainingCount > 0,
  ).length

  return (
    <section className="cny-festival" aria-label="新春抽獎與紅包會場">
      <header className="cny-header">
        <button
          type="button"
          className="cny-back-btn"
          onClick={runtime.actions.exit}
          aria-label="回大廳"
        >
          ← 大廳
        </button>
        <h2 className="cny-title">🏮 777 新春賀歲會場</h2>
        <div className="cny-hud">
          <span className="cny-coins-pill" aria-label="持有農場金幣">
            🪙 {formatWalletLabel(festival.coins)}
          </span>
          <button
            type="button"
            className="cny-mute-btn"
            onClick={festival.toggleMute}
            aria-pressed={festival.muted}
            aria-label="音效開關"
          >
            {festival.muted ? '🔇' : '🔊'}
          </button>
        </div>
      </header>

      <nav className="cny-tabs" role="tablist" aria-label="新春活動分頁">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'lottery'}
          className={tab === 'lottery' ? 'cny-tab is-active' : 'cny-tab'}
          onClick={() => setTab('lottery')}
        >
          🎰 新春大抽獎
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'red-packet'}
          className={tab === 'red-packet' ? 'cny-tab is-active' : 'cny-tab'}
          onClick={() => setTab('red-packet')}
        >
          🧧 紅包系統
          {openPackets > 0 && <span className="cny-tab-badge">{openPackets}</span>}
        </button>
      </nav>

      {festival.error && (
        <div role="alert" className="cny-alert is-error">
          {festival.error}
        </div>
      )}

      {festival.banner && (
        <div className={`cny-alert is-${festival.banner.tone}`} role="status">
          <div>
            <strong>{festival.banner.title}</strong>
            <span>{festival.banner.detail}</span>
          </div>
          <button
            type="button"
            className="cny-banner-close"
            onClick={festival.clearBanner}
            aria-label="關閉提示"
          >
            ✕
          </button>
        </div>
      )}

      <div className="cny-body">
        {tab === 'lottery' ? (
          <LotteryTab
            board={festival.board}
            part={festival.part}
            coins={festival.coins}
            loaded={festival.loaded}
            busy={festival.busy}
            spinning={festival.spinning}
            onDraw={() => {
              void festival.drawLottery()
            }}
          />
        ) : (
          <RedPacketTab
            board={festival.board}
            myUid={runtime.me.uid}
            coins={festival.coins}
            busy={festival.busy}
            onSend={festival.sendRedPacket}
            onClaim={(packetId) => {
              void festival.claimRedPacket(packetId)
            }}
            onReclaim={(packetId) => {
              void festival.reclaimRedPacket(packetId)
            }}
          />
        )}
      </div>
    </section>
  )
}

export default LunarNewYear
