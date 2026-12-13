import { Children, useEffect, useId, useRef, type CSSProperties, type ReactNode } from 'react'
import { FARM_ASSET_URLS, type FarmAssetKey } from '../assets.manifest.ts'
import type { FarmOverlayModel } from './farm-overlay.hooks.ts'
import { FARM_CANVAS, farmCanvasLayout } from '../scene/canvas-layout.helper.ts'
import { useFarmLocale } from './locale.context.ts'
import { TOOL_HINTS } from './tool-hints.catalog.ts'

const FarmSceneTool = ({
  label,
  compactLabel,
  asset,
  hint,
  disabledReason,
  disabled = false,
  pressed,
  onClick,
  children,
  icon,
  onHintChange,
  hintId,
}: {
  label: string
  compactLabel?: string
  asset: FarmAssetKey
  hint?: string
  disabledReason?: string
  disabled?: boolean
  pressed?: boolean
  onClick(): void
  children?: ReactNode
  icon?: ReactNode
  onHintChange?(description: string | null): void
  hintId?: string
}) => {
  const { t } = useFarmLocale()
  const id = useId()
  const explanation = hint ?? t(TOOL_HINTS[asset] ?? 'hintArea')
  const description = disabled
    ? `${explanation} ${disabledReason ?? t('actionUnavailable')}`
    : explanation
  return (
    <span
      className="farm-tool-wrap"
      tabIndex={disabled ? 0 : undefined}
      aria-describedby={hintId ?? id}
      onPointerEnter={() => onHintChange?.(description)}
      onPointerLeave={(event) => {
        if (!event.currentTarget.contains(document.activeElement)) onHintChange?.(null)
      }}
      onFocus={() => onHintChange?.(description)}
      onBlur={(event) => {
        if (!event.currentTarget.matches(':hover')) onHintChange?.(null)
      }}
    >
      <button
        type="button"
        className="farm-scene-tool"
        aria-label={label}
        aria-describedby={hintId ?? id}
        title={description}
        aria-pressed={pressed}
        disabled={disabled}
        onClick={onClick}
      >
        {icon ?? <img src={FARM_ASSET_URLS[asset]} alt="" />}
        <span data-short={compactLabel}>{label}</span>
        {children}
      </button>
      {!onHintChange && (
        <span className="farm-tool-tip" role="tooltip" id={id}>
          {description}
        </span>
      )}
    </span>
  )
}

const FarmMoreTools = ({ children }: { children: ReactNode }) => {
  const { t } = useFarmLocale()
  const details = useRef<HTMLDetailsElement>(null)
  return (
    <details
      ref={details}
      className="farm-more-tools"
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !details.current?.open) return
        event.stopPropagation()
        details.current.open = false
        details.current.querySelector('summary')?.focus()
      }}
    >
      <summary className="farm-scene-tool" title={t('hintMore')}>
        <span className="farm-more-symbol" aria-hidden="true">
          ···
        </span>
        <span>{t('moreTools')}</span>
      </summary>
      <div
        className="farm-more-content"
        onClick={(event) => {
          if (event.target instanceof HTMLElement && event.target.closest('button')) {
            if (details.current) {
              details.current.open = false
              details.current.querySelector('summary')?.focus()
            }
          }
        }}
      >
        {children}
      </div>
    </details>
  )
}

const FarmProductionToolbar = ({
  overlay,
  children,
}: {
  overlay: FarmOverlayModel
  children?: ReactNode
}) => {
  const { t } = useFarmLocale()
  const size = overlay.size ?? { width: 1280, height: 720 }
  const frame = farmCanvasLayout(size.width, size.height)
  const nav = useRef<HTMLElement>(null)
  useEffect(() => {
    nav.current?.querySelector<HTMLButtonElement>('button')?.focus()
  }, [])
  const tools = Children.toArray(children)
  const canvasWidth = FARM_CANVAS.width * frame.scale
  const narrow = canvasWidth < 640
  const primaryCount = narrow && tools.length > 3 ? 2 : 4
  const spaceForHome = narrow ? Math.max(16, 68 - frame.left) : 16
  const railWidth = Math.min(680, canvasWidth - spaceForHome)
  const name = overlay.panel.name === 'pasture' ? 'workshop' : 'pasture'
  const toolbar = (
    <nav
      ref={nav}
      className="farm-scene-rail"
      data-narrow={narrow}
      aria-label={t('productionAreas')}
      style={
        {
          width: railWidth,
          left: narrow ? 8 / frame.scale : '50%',
          maxWidth: 'none',
          bottom: 8 / frame.scale,
          transform: `${narrow ? '' : 'translateX(-50%) '}scale(${1 / frame.scale})`,
          transformOrigin: narrow ? 'bottom left' : 'bottom center',
          '--farm-popover-width': `${Math.max(1, railWidth - 10)}px`,
          '--farm-popover-height': `${Math.max(80, size.height - 90)}px`,
        } as CSSProperties
      }
    >
      {(!narrow || !overlay.own) && (
        <FarmSceneTool
          label={t('backToFarm')}
          compactLabel={t('back')}
          asset="tool-home"
          onClick={overlay.close}
        />
      )}
      <FarmSceneTool
        label={t(name)}
        asset={name === 'pasture' ? 'actor-cow' : 'tool-workshop'}
        onClick={() => overlay.open(name)}
      />
      {tools.slice(0, primaryCount)}
      {tools.length > primaryCount && <FarmMoreTools>{tools.slice(primaryCount)}</FarmMoreTools>}
    </nav>
  )
  return toolbar
}
export { FarmProductionToolbar, FarmSceneTool, FarmMoreTools }
