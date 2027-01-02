import type { FestivalBoard } from '../model/festival.dto.ts'
import type { SendRedPacketInput } from '../model/festival.reducer.ts'
import { RedPacketCard } from './RedPacketCard.tsx'
import { RedPacketSendForm } from './RedPacketSendForm.tsx'

interface RedPacketTabProps {
  board: FestivalBoard
  myUid: string
  coins: number | null | undefined
  busy: boolean
  onSend: (input: SendRedPacketInput) => Promise<boolean>
  onClaim: (packetId: string) => void
  onReclaim: (packetId: string) => void
}

const RedPacketTab = ({
  board,
  myUid,
  coins,
  busy,
  onSend,
  onClaim,
  onReclaim,
}: RedPacketTabProps) => {
  const canWallet = coins !== null && coins !== undefined

  return (
    <div className="cny-grid">
      <RedPacketSendForm coins={coins} busy={busy} onSend={onSend} />
      <div className="cny-packet-wall">
        <h3 className="cny-section-title">🏮 大廳紅包牆（{board.redPackets.length}）</h3>
        {board.redPackets.length === 0 ? (
          <div className="cny-card">
            <p className="cny-empty">暫時未有紅包，快啲派第一封利是俾大家賀年！</p>
          </div>
        ) : (
          <div className="cny-packet-list">
            {board.redPackets.map((packet) => (
              <RedPacketCard
                key={packet.id}
                packet={packet}
                myUid={myUid}
                canWallet={canWallet}
                busy={busy}
                onClaim={onClaim}
                onReclaim={onReclaim}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

export { RedPacketTab }
