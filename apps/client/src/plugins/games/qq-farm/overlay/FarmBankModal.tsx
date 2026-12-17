import { useCallback, useState } from 'react'
import type { Uid } from '@/kernel/sdk.ts'
import { FarmBankExchangeTab } from './FarmBankExchangeTab.tsx'
import { FarmBankSavingsTab } from './FarmBankSavingsTab.tsx'
import { FarmBankTradeTab } from './FarmBankTradeTab.tsx'
import { FarmModal } from './FarmModal.tsx'
import { friendsFor } from './friend-rail.helper.ts'
import type { FarmOverlayModel } from './farm-overlay.hooks.ts'
import { useFarmLocale } from './locale.context.ts'

type BankTab = 'savings' | 'exchange' | 'trade'

interface FarmBankModalProps {
  overlay: FarmOverlayModel
  meUid: Uid
  initialTab?: BankTab
}

const FarmBankModal = ({ overlay, meUid, initialTab = 'savings' }: FarmBankModalProps) => {
  const { t } = useFarmLocale()
  const [tab, setTab] = useState<BankTab>(initialTab)
  const { channel, snapshot, teammates, now, close } = overlay
  const friends = friendsFor(meUid, teammates, snapshot.roomState, now, snapshot.farmSeats)
  const friendUidsKey = friends
    .filter((friend) => friend.hasFarm !== false)
    .map((friend) => friend.uid)
    .join(',')

  const subscribeFriendsRef = useCallback(
    (node: HTMLDivElement | null) => {
      if (!node || !friendUidsKey) return
      const uids = friendUidsKey.split(',')
      for (const uid of uids) {
        channel.emit('farm:friend-interest', { source: 'bank', uid, visible: true })
      }
      return () => {
        for (const uid of uids) {
          channel.emit('farm:friend-interest', { source: 'bank', uid, visible: false })
        }
      }
    },
    [channel, friendUidsKey],
  )

  return (
    <FarmModal title={t('bank')} onClose={close} className="farm-bank-modal">
      <div ref={subscribeFriendsRef}>
        <p className="farm-bank-subtitle">{t('bankSubtitle')}</p>
        <div className="farm-tabs" role="tablist">
          {(
            [
              ['savings', 'bankTabSavings'],
              ['exchange', 'bankTabExchange'],
              ['trade', 'bankTabTrade'],
            ] as const
          ).map(([id, key]) => (
            <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)}>
              {t(key)}
            </button>
          ))}
        </div>
        {tab === 'savings' && <FarmBankSavingsTab overlay={overlay} />}
        {tab === 'exchange' && <FarmBankExchangeTab overlay={overlay} />}
        {tab === 'trade' && <FarmBankTradeTab overlay={overlay} meUid={meUid} />}
      </div>
    </FarmModal>
  )
}

export { FarmBankModal }
