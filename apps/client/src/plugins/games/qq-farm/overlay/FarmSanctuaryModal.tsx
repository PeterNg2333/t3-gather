import { useState } from 'react'
import { FarmModal } from './FarmModal.tsx'
import { ExpeditionTabPanel } from './FarmSanctuaryExpeditionTab.tsx'
import { ApiaryTabPanel, GalleryTabPanel, WishingTreeTabPanel } from './FarmSanctuaryTabs.tsx'
import type { FarmOverlayModel } from './farm-overlay.hooks.ts'
import { useFarmLocale } from './locale.context.ts'

type SanctuaryTab = 'expedition' | 'wishing-tree' | 'gallery' | 'apiary'

const OWN_TABS = [
  ['expedition', 'expeditionTab'],
  ['wishing-tree', 'wishingTreeTab'],
  ['gallery', 'galleryTab'],
  ['apiary', 'apiaryTab'],
] as const

const VISITOR_TABS = [
  ['wishing-tree', 'wishingTreeTab'],
  ['gallery', 'galleryTab'],
] as const

const FarmSanctuaryModal = ({ overlay }: { overlay: FarmOverlayModel }) => {
  const { t } = useFarmLocale()
  const tabs = overlay.own ? OWN_TABS : VISITOR_TABS
  const [selected, setSelected] = useState<SanctuaryTab>(
    overlay.own ? 'expedition' : 'wishing-tree',
  )
  const activeTab: SanctuaryTab = tabs.some(([id]) => id === selected) ? selected : tabs[0][0]

  return (
    <FarmModal title={t('sanctuaryTitle')} onClose={overlay.close}>
      <div className="farm-tabs" role="tablist">
        {tabs.map(([id, key]) => (
          <button
            type="button"
            role="tab"
            key={id}
            aria-selected={activeTab === id}
            aria-pressed={activeTab === id}
            onClick={() => setSelected(id)}
          >
            {t(key)}
          </button>
        ))}
      </div>
      {activeTab === 'expedition' && overlay.own && <ExpeditionTabPanel overlay={overlay} />}
      {activeTab === 'wishing-tree' && <WishingTreeTabPanel overlay={overlay} />}
      {activeTab === 'gallery' && <GalleryTabPanel overlay={overlay} />}
      {activeTab === 'apiary' && overlay.own && <ApiaryTabPanel overlay={overlay} />}
    </FarmModal>
  )
}

export { FarmSanctuaryModal }
