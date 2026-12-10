import type { Uid } from '@/kernel/sdk.ts'
import { FARM_ASSET_URLS } from '../assets.manifest.ts'
import { FARM_CANVAS, farmCanvasLayout } from '../scene/canvas-layout.helper.ts'
import type { FarmOverlayModel } from './farm-overlay.hooks.ts'
import { useFarmLocale } from './locale.context.ts'

const FarmHomeButton = ({ overlay, me }: { overlay: FarmOverlayModel; me: Uid }) => {
  const { locale } = useFarmLocale()
  const canvas = farmCanvasLayout(overlay.size.width, overlay.size.height)
  const width = FARM_CANVAS.width * canvas.scale
  const height = FARM_CANVAS.height * canvas.scale
  const narrow = width < 640
  const production = overlay.panel.name === 'pasture' || overlay.panel.name === 'workshop'
  const label = locale === 'tc' ? '回自己農場' : 'Back to my farm'
  return (
    <button
      type="button"
      className="farm-home-button"
      aria-label={label}
      title={label}
      disabled={overlay.snapshot.busy || !overlay.snapshot.entryReady}
      inert={overlay.panel.name !== null && !production}
      data-at-home={overlay.own && !production}
      style={{
        left: narrow ? overlay.size.width - 52 : canvas.left + width - 72,
        top: canvas.top + height - (narrow ? 52 : width < 1050 ? 144 : 166),
      }}
      onClick={() => {
        if (overlay.own) overlay.close()
        else overlay.visit(me)
      }}
    >
      <img src={FARM_ASSET_URLS['tool-home']} alt="" />
      <span>{narrow ? (locale === 'tc' ? '回家' : 'Home') : label}</span>
    </button>
  )
}

export { FarmHomeButton }
