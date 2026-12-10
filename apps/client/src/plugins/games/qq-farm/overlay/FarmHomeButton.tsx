import type { Uid } from '@/kernel/sdk.ts'
import { FARM_ASSET_URLS } from '../assets.manifest.ts'
import { homeButtonLayout, homeButtonShown } from '../scene/production-layout.helper.ts'
import type { FarmOverlayModel } from './farm-overlay.hooks.ts'
import { useFarmLocale } from './locale.context.ts'

const FarmHomeButton = ({ overlay, me }: { overlay: FarmOverlayModel; me: Uid }) => {
  const { t } = useFarmLocale()
  if (!homeButtonShown(overlay.own, overlay.panel.name)) return null
  const layout = homeButtonLayout(overlay.size)
  const production = overlay.panel.name === 'pasture' || overlay.panel.name === 'workshop'
  const label = t('homeLabel')
  return (
    <button
      type="button"
      className="farm-home-button"
      aria-label={label}
      title={label}
      disabled={overlay.snapshot.busy || !overlay.snapshot.entryReady}
      inert={overlay.panel.name !== null && !production}
      style={{ left: layout.left, top: layout.top }}
      onClick={() => {
        if (overlay.own) overlay.close()
        else overlay.visit(me)
      }}
    >
      <img src={FARM_ASSET_URLS['tool-home']} alt="" />
      <span>{layout.narrow ? t('homeShort') : label}</span>
    </button>
  )
}

export { FarmHomeButton }
