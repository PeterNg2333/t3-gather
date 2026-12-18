import { FortuneCard } from './FortuneCard.tsx'
import { FortuneStage } from './FortuneStage.tsx'
import { fortuneSeal, fortuneTone, stickOfIndex } from './fortune.reducer.ts'
import type { FortuneRuntime } from './fortune.sync.ts'
import { useFortune, type Phase } from './fortune.hook.ts'
import './fortune.css'

const ParchmentClouds = () => (
  <svg
    className="fortune-bg-clouds"
    viewBox="0 0 1200 720"
    preserveAspectRatio="xMidYMid slice"
    aria-hidden="true"
  >
    <g fill="none" stroke="#DFD0B4" strokeWidth="2.2" strokeLinecap="round" opacity="0.65">
      <path d="M 900 220 c 22 -24 58 -22 72 4 c 24 -12 56 4 52 32 c 18 4 28 24 14 40 c -14 14 -102 16 -144 8 c -28 -6 -32 -36 -10 -50 c -8 -16 4 -34 16 -34 Z" />
      <path d="M 936 250 c 16 -14 42 -12 52 4 c 16 -8 36 4 32 22" />
      <path d="M 848 286 h 298 M 874 302 h 232" opacity="0.65" />
      <path d="M 48 524 c 20 -22 52 -20 66 2 c 22 -10 52 4 48 30 c 16 4 26 22 12 36 c -14 14 -94 14 -132 6 c -26 -4 -28 -32 -8 -46 c -6 -14 4 -28 14 -28 Z" />
      <path d="M 22 578 h 210 M 54 594 h 154" opacity="0.65" />
    </g>
  </svg>
)

const buttonText = (phase: Phase, loading: boolean, busy: boolean): string => {
  if (loading) return '載入中…'
  if (busy) return '確認中…'
  if (phase === 'shaking') return '搖籤中…'
  if (phase === 'revealing') return '出籤中…'
  return '點擊求籤'
}

const costNoteText = (options: {
  error: string
  loading: boolean
  nextCost: number
  coins: number | null | undefined
}): string => {
  if (options.error) return options.error
  if (options.loading) return '讀取今日求籤紀錄中…'
  if (options.nextCost === 0) return ''
  if (options.coins === null)
    return `本次需 ${options.nextCost} 金幣 · 請先開啟一次「QQ 農場」領取起始金幣`
  if (options.coins !== undefined && options.coins < options.nextCost) {
    return `金幣不足！本次需 ${options.nextCost} 金幣（目前 ${options.coins} 金幣）`
  }
  return ''
}

const formatCoinsLabel = (coins: number | null | undefined): string => {
  if (coins === undefined) return '…'
  return coins === null ? '未開農場' : String(coins)
}

const Fortune = (runtime: FortuneRuntime) => {
  const fortune = useFortune(runtime)
  const stick = stickOfIndex(fortune.stickIndex)
  const tone = fortuneTone(stick.level)
  const seal = fortuneSeal(tone)
  const note = costNoteText({
    error: fortune.error,
    loading: fortune.loading,
    nextCost: fortune.nextCost,
    coins: fortune.coins,
  })

  return (
    <section className="fortune" aria-label="每日求籤">
      <ParchmentClouds />
      <button
        type="button"
        className="fortune-exit"
        onClick={runtime.actions.exit}
        aria-label="回大廳"
      >
        ← 大廳
      </button>
      <div className="fortune-hud">
        <span className="fortune-coins-pill" aria-label="持有金幣">
          🪙 {formatCoinsLabel(fortune.coins)}
        </span>
        <button
          type="button"
          className="fortune-mute"
          onClick={fortune.toggleMute}
          aria-pressed={fortune.muted}
          aria-label="音效開關"
        >
          {fortune.muted ? '🔇' : '🔊'}
        </button>
      </div>

      {fortune.phase === 'revealed' ? (
        <FortuneCard
          stick={stick}
          stickIndex={fortune.stickIndex}
          tone={tone}
          seal={seal}
          utcDay={fortune.utcDay}
          drawsToday={fortune.drawsToday}
          nextCost={fortune.nextCost}
          busy={fortune.busy}
          onDrawAgain={fortune.drawAgain}
          onResetDev={() => {
            void fortune.resetDrawDev()
          }}
        />
      ) : (
        <FortuneStage
          phase={fortune.phase}
          seal={seal}
          tone={tone}
          buttonLabel={buttonText(fortune.phase, fortune.loading, fortune.busy)}
          canDraw={fortune.canDraw}
          showStickIcon={fortune.phase === 'draw' && !fortune.loading && !fortune.busy}
          note={note}
          warnNote={Boolean(fortune.error) || fortune.insufficientCoins}
          onDraw={() => {
            void fortune.startDraw()
          }}
        />
      )}
    </section>
  )
}

export default Fortune
