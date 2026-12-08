import { useEffect, useRef, type ReactNode } from 'react'
import { FARM_ASSET_URLS, type FarmAssetKey } from '../assets.manifest.ts'
import type { FarmOverlayModel } from './farm-overlay.hooks.ts'
import { useFarmLocale } from './locale.context.ts'

const FarmSceneTool = ({
  label,
  asset,
  disabled = false,
  pressed,
  onClick,
  children,
}: {
  label: string
  asset: FarmAssetKey
  disabled?: boolean
  pressed?: boolean
  onClick(): void
  children?: ReactNode
}) => (
  <button
    type="button"
    className="farm-scene-tool"
    aria-label={label}
    title={label}
    aria-pressed={pressed}
    disabled={disabled}
    onClick={onClick}
  >
    <img src={FARM_ASSET_URLS[asset]} alt="" />
    <span>{label}</span>
    {children}
  </button>
)
const FarmProductionToolbar = ({
  overlay,
  children,
}: {
  overlay: FarmOverlayModel
  children?: ReactNode
}) => {
  const { t } = useFarmLocale()
  const back = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    back.current?.focus()
  }, [])
  return (
    <nav className="farm-scene-rail" aria-label={t('productionAreas')}>
      <button
        ref={back}
        type="button"
        className="farm-scene-tool"
        onClick={overlay.close}
        aria-label={t('backToFarm')}
        title={t('backToFarm')}
      >
        <img src={FARM_ASSET_URLS['tool-home']} alt="" />
        <span>{t('backToFarm')}</span>
      </button>
      {(['pasture', 'workshop'] as const).map((name) => (
        <button
          key={name}
          type="button"
          className="farm-scene-tool"
          aria-label={t(name)}
          title={t(name)}
          aria-pressed={overlay.panel.name === name}
          onClick={() => overlay.open(name)}
        >
          <img src={FARM_ASSET_URLS[name === 'pasture' ? 'actor-cow' : 'tool-workshop']} alt="" />
          <span>{t(name)}</span>
        </button>
      ))}
      {children}
    </nav>
  )
}
export { FarmProductionToolbar, FarmSceneTool }
