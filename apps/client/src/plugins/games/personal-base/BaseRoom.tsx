import { resolveAsset } from '@/shared/assets/asset-library.helper.ts'
import { BASE_LIMITS, FURNITURE } from './base.catalog.ts'
import type { BaseModel } from './base.hooks.ts'

const BaseRoom = ({ model }: { model: BaseModel }) => {
  const {
    base,
    background,
    own,
    owner,
    setPanel,
    selected,
    selection,
    busy,
    move,
    assetState,
    setSelected,
  } = model
  return (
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
  )
}
export { BaseRoom }
