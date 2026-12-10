import { AssetLibraryPanel } from '@/shared/components/AssetLibraryPanel.tsx'
import { BASE_BACKGROUNDS, BASE_LIMITS, FURNITURE, FURNITURE_KINDS } from './base.catalog.ts'
import type { BaseItem, BaseState } from './base.dto.ts'
import type { BaseModel } from './base.hooks.ts'
import { BasePanel } from './BasePanel.tsx'
import { BaseAllowance } from './BaseAllowance.tsx'

const BaseToolbar = ({ model }: { model: BaseModel }) => {
  const { own, panel, setPanel, selection, selected, busy, move, act, setSelected, runtime } = model
  return (
    <footer className="base-toolbar">
      {own ? (
        <>
          <button type="button" onClick={() => setPanel(panel === 'shop' ? null : 'shop')}>
            🛒 Shop
          </button>
          {selection && selected ? (
            <>
              <span className="base-help">Select a floor tile or use arrow keys.</span>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  move(
                    selection.x,
                    selection.y,
                    ((selection.rotation + 90) % 360) as BaseItem['rotation'],
                  )
                }
              >
                ↻ Rotate
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  void act({ type: 'sell', itemId: selected })
                  setSelected(null)
                }}
              >
                Sell · {Math.floor(FURNITURE[selection.kind].price / 2)} 🪙
              </button>
            </>
          ) : (
            <span className="base-help">Choose furniture to arrange your room.</span>
          )}
        </>
      ) : (
        <button type="button" onClick={() => runtime.actions.visit(runtime.me.uid)}>
          🏡 My Base
        </button>
      )}
    </footer>
  )
}
const BaseShop = ({ model }: { model: BaseModel }) => {
  const { base, own, busy, runtime, act } = model
  return (
    <>
      {base && own && (
        <BaseAllowance
          base={base}
          busy={busy}
          now={runtime.now}
          onClaim={() => void act({ type: 'claim-allowance' })}
        />
      )}
      <p className="base-panel-hint">
        500 decorating coins to start. Sell furniture for half its price. Up to 24 pieces.
      </p>
      <div className="base-shop-grid">
        {FURNITURE_KINDS.filter((kind) => kind !== 'custom').map((kind) => (
          <button
            key={kind}
            type="button"
            disabled={
              busy ||
              !base ||
              base.coins < FURNITURE[kind].price ||
              Object.keys(base.items).length >= BASE_LIMITS.maxItems
            }
            onClick={() => void act({ type: 'buy', kind })}
          >
            <span>{FURNITURE[kind].icon}</span>
            {FURNITURE[kind].name}
            <small>{FURNITURE[kind].price} 🪙</small>
          </button>
        ))}
      </div>
    </>
  )
}
const BaseWorkshop = ({ model }: { model: BaseModel }) => {
  const { base, busy, act, assets, assetState, uploadKind, setUploadKind } = model
  if (!base) return null
  return (
    <>
      <label>
        Room background
        <select
          value={base.background}
          onChange={(event) =>
            void act({
              type: 'background',
              background: event.target.value as BaseState['background'],
            })
          }
        >
          {BASE_BACKGROUNDS.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Upload type
        <select
          value={uploadKind}
          onChange={(event) => setUploadKind(event.target.value as 'furniture' | 'background')}
        >
          <option value="furniture">Furniture</option>
          <option value="background">Background</option>
        </select>
      </label>
      <p className="base-panel-hint">
        Select an image to{' '}
        {uploadKind === 'furniture' ? 'buy a custom piece for 20 coins' : 'apply it to your room'}.
      </p>
      <AssetLibraryPanel
        library={assetState.library}
        loading={assetState.loading || busy}
        kind={uploadKind}
        onUpload={(file, kind) => assets.upload(file, kind)}
        onRemove={(id, assetId) => assets.remove(id, assetId)}
        onSelect={(assetId) =>
          void act(
            uploadKind === 'furniture'
              ? { type: 'buy', kind: 'custom', assetId }
              : { type: 'background', background: base.background, assetId },
          )
        }
      />
    </>
  )
}
const BaseFriends = ({ model }: { model: BaseModel }) => {
  const { teammates, setPanel, runtime } = model
  return (
    <div className="base-friends">
      {teammates.map((member) => (
        <button
          key={member.uid}
          type="button"
          onClick={() => {
            setPanel(null)
            runtime.actions.visit(member.uid)
          }}
        >
          🏡 {member.isSelf ? 'My Base' : member.displayName}
        </button>
      ))}
    </div>
  )
}
const BaseDialogs = ({ model }: { model: BaseModel }) => {
  const { panel, setPanel, base } = model
  if (!panel) return null
  return (
    <BasePanel
      label={
        panel === 'shop'
          ? 'Furniture shop'
          : panel === 'workshop'
            ? 'Base workshop'
            : 'Visit a base'
      }
      onClose={() => setPanel(null)}
    >
      <header>
        <h2>
          {panel === 'shop' ? 'Furniture shop' : panel === 'workshop' ? 'Workshop' : 'Friends'}
        </h2>
        <button type="button" onClick={() => setPanel(null)} aria-label="Close base panel">
          ×
        </button>
      </header>
      {panel === 'shop' && <BaseShop model={model} />}
      {panel === 'workshop' && base && <BaseWorkshop model={model} />}
      {panel === 'friends' && <BaseFriends model={model} />}
    </BasePanel>
  )
}
export { BaseDialogs, BaseToolbar }
