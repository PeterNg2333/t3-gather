import type { RedPacket, RedPacketClaim } from '../model/festival.dto.ts'
import { luckiestClaimUid } from '../model/festival.reducer.ts'

interface RedPacketCardProps {
  packet: RedPacket
  myUid: string
  canWallet: boolean
  busy: boolean
  onClaim: (packetId: string) => void
  onReclaim: (packetId: string) => void
}

interface PacketActionsProps {
  packet: RedPacket
  myClaim: RedPacketClaim | null
  isOpen: boolean
  isSender: boolean
  canWallet: boolean
  busy: boolean
  onClaim: (packetId: string) => void
  onReclaim: (packetId: string) => void
}

const PacketActions = ({
  packet,
  myClaim,
  isOpen,
  isSender,
  canWallet,
  busy,
  onClaim,
  onReclaim,
}: PacketActionsProps) => (
  <div className="cny-packet-actions">
    {isOpen && !myClaim && (
      <button
        type="button"
        className="cny-claim-btn"
        disabled={!canWallet || busy}
        onClick={() => onClaim(packet.id)}
      >
        {canWallet ? '🧧 開紅包搶利是' : '需先開農場錢包'}
      </button>
    )}
    {myClaim && (
      <span className="cny-claimed-pill">🎉 你搶咗 {myClaim.amount.toLocaleString()} 金幣</span>
    )}
    {!isOpen && !myClaim && (
      <span className="cny-closed-pill">{packet.reclaimed ? '發包人已收回餘額' : '已搶光'}</span>
    )}
    {isOpen && isSender && canWallet && (
      <button
        type="button"
        className="cny-reclaim-btn"
        disabled={busy}
        onClick={() => onReclaim(packet.id)}
      >
        收回餘額 ({packet.remainingAmount.toLocaleString()})
      </button>
    )}
  </div>
)

const PacketClaims = ({
  claims,
  luckiestUid,
}: {
  claims: readonly RedPacketClaim[]
  luckiestUid: string | null
}) => {
  if (claims.length === 0) return null
  return (
    <ul className="cny-claim-list">
      {claims.map((claim) => (
        <li key={claim.uid} className="cny-claim-row">
          <span>
            {claim.name}
            {luckiestUid === claim.uid && <span className="cny-lucky-tag">🏆 手氣最佳</span>}
          </span>
          <strong>+{claim.amount.toLocaleString()} 🪙</strong>
        </li>
      ))}
    </ul>
  )
}

const RedPacketCard = ({
  packet,
  myUid,
  canWallet,
  busy,
  onClaim,
  onReclaim,
}: RedPacketCardProps) => {
  const myClaim = packet.claims.find((entry) => entry.uid === myUid) ?? null
  const isOpen = !packet.reclaimed && packet.remainingCount > 0 && packet.remainingAmount > 0
  const claimedCount = packet.totalCount - packet.remainingCount

  return (
    <article className={isOpen ? 'cny-packet-card is-open' : 'cny-packet-card is-done'}>
      <header className="cny-packet-head">
        <div>
          <div className="cny-packet-sender">
            🧧 {packet.senderName}
            <span className="cny-badge">{packet.mode === 'lucky' ? '拚手氣' : '均分'}</span>
          </div>
          <p className="cny-packet-greeting">「{packet.greeting}」</p>
        </div>
        <div className="cny-packet-total">
          <strong>{packet.totalAmount.toLocaleString()}</strong>
          <span>
            已領 {claimedCount}/{packet.totalCount} 封
          </span>
        </div>
      </header>
      <PacketActions
        packet={packet}
        myClaim={myClaim}
        isOpen={isOpen}
        isSender={packet.senderUid === myUid}
        canWallet={canWallet}
        busy={busy}
        onClaim={onClaim}
        onReclaim={onReclaim}
      />
      <PacketClaims claims={packet.claims} luckiestUid={luckiestClaimUid(packet)} />
    </article>
  )
}

export { RedPacketCard }
