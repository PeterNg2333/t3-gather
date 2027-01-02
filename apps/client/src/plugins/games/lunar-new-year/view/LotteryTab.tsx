import { LOTTERY_DRAW_COST, LOTTERY_SEED_MONEY } from '../constants.ts'
import { PRIZE_TIERS, prizeTierById } from '../model/festival.catalog.ts'
import type { FestivalBoard, FestivalPart } from '../model/festival.dto.ts'

interface LotteryTabProps {
  board: FestivalBoard
  part: FestivalPart | null
  coins: number | null | undefined
  loaded: boolean
  busy: boolean
  spinning: boolean
  onDraw: () => void
}

const drawHintText = (coins: number | null | undefined, pool: number): string => {
  if (coins === null) return '請先進入一次「QQ 農場」領取起始金幣。'
  if (coins !== undefined && coins < LOTTERY_DRAW_COST) {
    return `金幣不足（需要 ${LOTTERY_DRAW_COST} 金幣，目前 ${coins.toLocaleString()} 金幣）`
  }
  if (pool <= 0) return '獎池待補充，每次抽獎會注入 100 金幣至獎池！'
  return `起始 Seed Money ${LOTTERY_SEED_MONEY.toLocaleString()} · 每抽 100 金幣注入獎池`
}

const LotteryTab = ({ board, part, coins, loaded, busy, spinning, onDraw }: LotteryTabProps) => {
  const insufficient = coins !== undefined && (coins === null || coins < LOTTERY_DRAW_COST)
  const canDraw = loaded && !busy && !insufficient
  const hint = drawHintText(coins, board.lotteryPool)

  return (
    <div className="cny-grid">
      <div className="cny-card cny-jackpot-card">
        <div className="cny-jackpot-eyebrow">🧧 新春超級大獎池 · SEED MONEY</div>
        <div className="cny-jackpot-amount" aria-label="獎池總額">
          🪙 {board.lotteryPool.toLocaleString()}
        </div>
        <div className="cny-jackpot-meta">
          全公司累計抽獎 {board.totalDraws.toLocaleString()} 次 · 單次投入 {LOTTERY_DRAW_COST} 金幣
        </div>
        <button
          type="button"
          className={spinning ? 'cny-draw-btn is-spinning' : 'cny-draw-btn'}
          disabled={!canDraw}
          onClick={onDraw}
        >
          {spinning ? '🎰 開獎中…' : `🎰 立即抽獎（${LOTTERY_DRAW_COST} 金幣）`}
        </button>
        <p className={insufficient ? 'cny-hint is-warn' : 'cny-hint'}>{hint}</p>

        {part && (
          <div className="cny-stats-row" aria-label="個人抽獎統計">
            <span>已抽 {part.draws} 次</span>
            <span>累計贏取 {part.totalWon.toLocaleString()}</span>
            <span>最高單次 {part.bestWin.toLocaleString()}</span>
          </div>
        )}
      </div>

      <div className="cny-side-stack">
        <div className="cny-card">
          <h3 className="cny-section-title">🏆 獎項與賠率表</h3>
          <ul className="cny-tier-list">
            {PRIZE_TIERS.map((tier) => (
              <li
                key={tier.id}
                className={tier.id === 'jackpot' ? 'cny-tier-item is-jackpot' : 'cny-tier-item'}
              >
                <span className="cny-tier-name">
                  {tier.icon} {tier.label}
                </span>
                <span className="cny-tier-payout">
                  {tier.payout.toLocaleString()} <small>({tier.oddsText})</small>
                </span>
              </li>
            ))}
          </ul>
        </div>

        <div className="cny-card">
          <h3 className="cny-section-title">🎊 最新中獎榜</h3>
          {board.recentDraws.length === 0 ? (
            <p className="cny-empty">未有人開獎，快啲做第一個頭彩幸運兒！</p>
          ) : (
            <ul className="cny-feed-list">
              {board.recentDraws.map((record) => {
                const tier = prizeTierById(record.tierId)
                return (
                  <li key={record.id} className="cny-feed-item">
                    <span className="cny-feed-who">
                      {tier.icon} {record.name}
                    </span>
                    <span className="cny-feed-prize">+{record.payout.toLocaleString()} 🪙</span>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  )
}

export { LotteryTab }
