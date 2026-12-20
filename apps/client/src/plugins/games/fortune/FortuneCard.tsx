import type { FortuneStick, FortuneTone } from './fortune.reducer.ts'

interface FortuneCardProps {
  stick: FortuneStick
  stickIndex: number
  tone: FortuneTone
  seal: string
  utcDay: string
  drawsToday: number
  nextCost: number
  busy: boolean
  onDrawAgain: () => void
  onResetDev: () => void
}

const FortuneCard = ({
  stick,
  stickIndex,
  tone,
  seal,
  utcDay,
  drawsToday,
  nextCost,
  busy,
  onDrawAgain,
  onResetDev,
}: FortuneCardProps) => (
  <div className="fortune-card">
    <div className="fortune-seal-row">
      <span className="fortune-seal" data-tone={tone}>
        {seal}
      </span>
      <span className="fortune-level" data-tone={tone}>
        {stick.level}
      </span>
    </div>
    <ol className="fortune-poem">
      {stick.poem.map((line, index) => (
        <li key={index}>{line}</li>
      ))}
    </ol>
    <p className="fortune-label">白話解</p>
    <p className="fortune-meaning">{stick.meaning}</p>
    {stick.advice && <p className="fortune-advice">{stick.advice}</p>}
    <p className="fortune-meta">
      第 {stickIndex + 1} 籤 · {utcDay} · 今日第 {Math.max(1, drawsToday)} 抽
    </p>
    <button type="button" className="fortune-again" onClick={onDrawAgain} disabled={busy}>
      {nextCost === 0 ? '免費求籤' : `再求一籤（${nextCost} 金幣）`}
    </button>
    {import.meta.env.DEV && (
      <button type="button" className="fortune-reset" onClick={onResetDev} disabled={busy}>
        重置今日次數（開發測試）
      </button>
    )}
  </div>
)

export { FortuneCard }
