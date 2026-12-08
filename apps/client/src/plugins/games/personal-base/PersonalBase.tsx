import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { AssetLibraryService, type GameRuntimeContext } from '@/kernel/sdk.ts'
import { AssetLibraryPanel } from '@/shared/components/AssetLibraryPanel.tsx'
import { resolveAsset } from '@/shared/assets/asset-library.helper.ts'
import { BASE_BACKGROUNDS, BASE_LIMITS, FURNITURE, FURNITURE_KINDS } from './base.catalog.ts'
import { BaseStateSchema, type BaseAction, type BaseItem, type BaseState } from './base.dto.ts'
import { changeBase, createBase } from './base.reducer.ts'
import { BasePanel } from './BasePanel.tsx'
import { BaseAllowance } from './BaseAllowance.tsx'
import './personal-base.css'

const PersonalBase = (runtime: GameRuntimeContext) => {
  const ownerId = runtime.location.playerId ?? runtime.me.uid
  const own = ownerId === runtime.me.uid
  const { openRoom, data } = runtime
  const room = useMemo(() => openRoom<BaseState>(ownerId), [openRoom, ownerId])
  const assets = useMemo(() => new AssetLibraryService(data, ownerId), [data, ownerId])
  const assetState = useSyncExternalStore(assets.subscribe, assets.get)
  const teammates = useSyncExternalStore(runtime.teammates.subscribe, runtime.teammates.get)
  const [base, setBase] = useState<BaseState | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [panel, setPanel] = useState<'shop' | 'workshop' | 'friends' | null>(null)
  const [uploadKind, setUploadKind] = useState<'furniture' | 'background'>('furniture')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(
    () =>
      room.subscribe(
        (value) => {
          if (value) {
            const result = BaseStateSchema.safeParse(value)
            if (result.success) setBase(result.data)
            else setError('This base cannot be loaded. Please update Gather.')
          } else if (own) {
            void room
              .transact((current) => current ?? createBase(ownerId))
              .catch((error: Error) => setError(error.message))
          } else setError('This teammate has not opened their base yet.')
        },
        (error) => setError(error.message),
      ),
    [room, own, ownerId],
  )
  const act = async (action: BaseAction) => {
    if (!own || busy) return
    setBusy(true)
    setError('')
    try {
      await room.transact((current, turn) => {
        if (!current) throw new Error('Open your base again to initialize it.')
        return changeBase(current, action, turn.player.uid, turn.now)
      })
    } catch (error) {
      setError(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }
  const selection = selected ? base?.items[selected] : undefined
  const move = (x: number, y: number, rotation = selection?.rotation ?? 0) => {
    if (selected && selection) void act({ type: 'move', itemId: selected, x, y, rotation })
  }
  const background = resolveAsset(assetState.library, base?.backgroundAssetId ?? undefined)
  const owner = teammates.find((member) => member.uid === ownerId)?.displayName ?? 'Teammate'
  return (
    <section
      className="personal-base"
      data-background={base?.background ?? 'meadow'}
      aria-label="Personal base"
    >
      <header className="base-header">
        <button type="button" onClick={runtime.actions.exit} aria-label="Leave base">
          ← Lobby
        </button>
        <strong>{own ? 'My Base' : `${owner}'s Base`}</strong>
        <span title="A separate decorating budget" aria-label="Decorating balance">
          🪙 {base?.coins ?? '…'}
        </span>
        <button
          type="button"
          onClick={() => setPanel(panel === 'friends' ? null : 'friends')}
          aria-label="Visit a base"
        >
          👥
        </button>
      </header>
      <div className="base-stage">
        <div
          className="base-room"
          data-background={base?.background ?? 'meadow'}
          style={background ? { backgroundImage: `url(${background.imageUrl})` } : undefined}
        >
          <div className="base-room-window" aria-hidden>
            {base?.background === 'night' ? '🌙' : base?.background === 'sunset' ? '🌅' : '☀️'}
          </div>
          <span className="base-room-title" aria-hidden>
            {own ? 'Home sweet home' : `Welcome to ${owner}'s home`}
          </span>
          {own && (
            <button
              type="button"
              className="base-workshop"
              onClick={() => setPanel('workshop')}
              title="Upload furniture or change the room background"
            >
              🧰<span>Workshop</span>
            </button>
          )}
          <div className="base-floor" role="group" aria-label="Room placement grid">
            {Array.from({ length: BASE_LIMITS.columns * BASE_LIMITS.rows }, (_, index) => {
              const x = index % BASE_LIMITS.columns
              const y = Math.floor(index / BASE_LIMITS.columns)
              return (
                <button
                  key={index}
                  type="button"
                  tabIndex={selected && own ? 0 : -1}
                  aria-label={`Place at column ${x + 1}, row ${y + 1}`}
                  disabled={!own || !selection || busy}
                  className="base-cell"
                  data-selecting={Boolean(selection)}
                  onClick={() => move(x, y)}
                />
              )
            })}
            {base &&
              Object.entries(base.items).map(([id, item]) => {
                const asset = resolveAsset(assetState.library, item.assetId ?? undefined)
                return (
                  <button
                    key={id}
                    type="button"
                    className="base-item"
                    aria-label={`${FURNITURE[item.kind].name} ${id}`}
                    aria-pressed={selected === id}
                    title={
                      own ? 'Select, then click a floor tile to move' : FURNITURE[item.kind].name
                    }
                    style={{
                      left: `${((item.x + 0.5) / BASE_LIMITS.columns) * 100}%`,
                      top: `${((item.y + 0.5) / BASE_LIMITS.rows) * 100}%`,
                      transform: `translate(-50%, -65%) rotate(${item.rotation}deg)`,
                      zIndex: item.kind === 'rug' ? 1 : item.y + 2,
                    }}
                    onClick={() => {
                      if (own) setSelected(selected === id ? null : id)
                    }}
                    onKeyDown={(event) => {
                      if (!own || !selection) return
                      const shift = {
                        ArrowLeft: [-1, 0],
                        ArrowRight: [1, 0],
                        ArrowUp: [0, -1],
                        ArrowDown: [0, 1],
                      }[event.key]
                      if (!shift) return
                      event.preventDefault()
                      move(
                        Math.max(0, Math.min(11, item.x + shift[0])),
                        Math.max(0, Math.min(7, item.y + shift[1])),
                      )
                    }}
                  >
                    {asset ? (
                      <img src={asset.imageUrl} alt="" draggable={false} />
                    ) : (
                      <span aria-hidden>{FURNITURE[item.kind].icon}</span>
                    )}
                  </button>
                )
              })}
          </div>
        </div>
      </div>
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
      {(error || assetState.error) && (
        <p className="base-error" role="alert">
          {error || assetState.error}
        </p>
      )}
      {!base && !error && (
        <p role="status" className="base-loading">
          Opening your room…
        </p>
      )}
      {panel && (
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
          {panel === 'shop' && (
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
          )}
          {panel === 'workshop' && base && (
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
                  onChange={(event) =>
                    setUploadKind(event.target.value as 'furniture' | 'background')
                  }
                >
                  <option value="furniture">Furniture</option>
                  <option value="background">Background</option>
                </select>
              </label>
              <p className="base-panel-hint">
                Select an image to{' '}
                {uploadKind === 'furniture'
                  ? 'buy a custom piece for 20 coins'
                  : 'apply it to your room'}
                .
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
          )}
          {panel === 'friends' && (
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
          )}
        </BasePanel>
      )}
    </section>
  )
}

export default PersonalBase
