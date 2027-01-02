import { useState } from 'react'
import {
  RED_PACKET_MAX_AMOUNT,
  RED_PACKET_MAX_COUNT,
  RED_PACKET_MAX_GREETING_CHARS,
  RED_PACKET_MIN_AMOUNT,
} from '../constants.ts'
import {
  RED_PACKET_AMOUNT_PRESETS,
  RED_PACKET_COUNT_PRESETS,
  RED_PACKET_GREETING_PRESETS,
  type RedPacketMode,
} from '../model/festival.catalog.ts'
import type { SendRedPacketInput } from '../model/festival.reducer.ts'

interface RedPacketSendFormProps {
  coins: number | null | undefined
  busy: boolean
  onSend: (input: SendRedPacketInput) => Promise<boolean>
}

const parsePositiveInt = (raw: string): number => {
  const num = Number.parseInt(raw, 10)
  return Number.isSafeInteger(num) ? num : 0
}

const isValidPacketRange = (totalAmount: number, totalCount: number): boolean =>
  totalAmount >= RED_PACKET_MIN_AMOUNT &&
  totalAmount <= RED_PACKET_MAX_AMOUNT &&
  totalCount >= 1 &&
  totalCount <= RED_PACKET_MAX_COUNT &&
  totalAmount >= totalCount

const ModeSelector = ({
  mode,
  onChange,
}: {
  mode: RedPacketMode
  onChange: (next: RedPacketMode) => void
}) => (
  <div className="cny-mode-row" role="radiogroup" aria-label="紅包分配方式">
    <button
      type="button"
      role="radio"
      aria-checked={mode === 'lucky'}
      className={mode === 'lucky' ? 'cny-mode-btn is-active' : 'cny-mode-btn'}
      onClick={() => onChange('lucky')}
    >
      🎲 拚手氣隨機
    </button>
    <button
      type="button"
      role="radio"
      aria-checked={mode === 'equal'}
      className={mode === 'equal' ? 'cny-mode-btn is-active' : 'cny-mode-btn'}
      onClick={() => onChange('equal')}
    >
      ⚖️ 均分紅包
    </button>
  </div>
)

const RedPacketSendForm = ({ coins, busy, onSend }: RedPacketSendFormProps) => {
  const [mode, setMode] = useState<RedPacketMode>('lucky')
  const [amountText, setAmountText] = useState('168')
  const [countText, setCountText] = useState('5')
  const [greeting, setGreeting] = useState<string>(RED_PACKET_GREETING_PRESETS[0])

  const totalAmount = parsePositiveInt(amountText)
  const totalCount = parsePositiveInt(countText)
  const canWallet = coins !== null && coins !== undefined
  const enoughCoins = canWallet && coins >= totalAmount
  const canSubmit = !busy && enoughCoins && isValidPacketRange(totalAmount, totalCount)

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault()
    if (!canSubmit) return
    void onSend({ mode, totalAmount, totalCount, greeting })
  }

  return (
    <form className="cny-card cny-send-form" onSubmit={handleSubmit}>
      <h3 className="cny-section-title">🧧 派發新年紅包</h3>
      <ModeSelector mode={mode} onChange={setMode} />

      <label className="cny-field">
        <span>總金額（農場金幣）</span>
        <input
          type="number"
          min={RED_PACKET_MIN_AMOUNT}
          max={RED_PACKET_MAX_AMOUNT}
          value={amountText}
          onChange={(event) => setAmountText(event.target.value)}
          aria-label="紅包總金額"
        />
      </label>
      <div className="cny-presets">
        {RED_PACKET_AMOUNT_PRESETS.map((value) => (
          <button
            key={value}
            type="button"
            className="cny-preset-chip"
            onClick={() => setAmountText(String(value))}
          >
            {value.toLocaleString()}
          </button>
        ))}
      </div>

      <label className="cny-field">
        <span>紅包封數（1–{RED_PACKET_MAX_COUNT} 封）</span>
        <input
          type="number"
          min={1}
          max={RED_PACKET_MAX_COUNT}
          value={countText}
          onChange={(event) => setCountText(event.target.value)}
          aria-label="紅包封數"
        />
      </label>
      <div className="cny-presets">
        {RED_PACKET_COUNT_PRESETS.map((value) => (
          <button
            key={value}
            type="button"
            className="cny-preset-chip"
            onClick={() => setCountText(String(value))}
          >
            {value} 封
          </button>
        ))}
      </div>

      <label className="cny-field">
        <span>賀年祝福語</span>
        <input
          type="text"
          maxLength={RED_PACKET_MAX_GREETING_CHARS}
          value={greeting}
          onChange={(event) => setGreeting(event.target.value)}
          placeholder={RED_PACKET_GREETING_PRESETS[0]}
          aria-label="賀年祝福語"
        />
      </label>
      <div className="cny-presets">
        {RED_PACKET_GREETING_PRESETS.map((text) => (
          <button
            key={text}
            type="button"
            className="cny-preset-chip"
            onClick={() => setGreeting(text)}
          >
            {text.slice(0, 8)}
          </button>
        ))}
      </div>

      <button type="submit" className="cny-draw-btn" disabled={!canSubmit}>
        🧧 派出 {totalAmount > 0 ? totalAmount.toLocaleString() : 0} 金幣紅包
      </button>
      {!canWallet && <p className="cny-hint is-warn">請先進入一次「QQ 農場」啟用金幣錢包。</p>}
      {canWallet && !enoughCoins && (
        <p className="cny-hint is-warn">金幣不足，目前餘額 {coins.toLocaleString()} 金幣。</p>
      )}
    </form>
  )
}

export { RedPacketSendForm }
