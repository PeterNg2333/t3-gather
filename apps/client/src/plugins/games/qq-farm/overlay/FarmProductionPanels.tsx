import {
  ANIMALS,
  DECORATIONS,
  FISH,
  PRODUCTION_LIMITS,
  RECIPES,
  WORKSHOPS,
  productionOf,
} from '@/plugins/games/qq-farm/model/production.catalog.ts'
import { CROP_CATALOG } from '@/plugins/games/qq-farm/model/crops.catalog.ts'
import { formatDurationShort } from '@/plugins/games/qq-farm/model/format.helper.ts'
import type {
  CropId,
  DecorationId,
  FishId,
  ProductId,
} from '@/plugins/games/qq-farm/model/types.ts'
import { FarmModal } from './FarmModal.tsx'
import type { FarmOverlayModel } from './farm-overlay.hooks.ts'

const FarmPasture = ({ overlay }: { overlay: FarmOverlayModel }) => {
  const { viewedFarm, own, now, snapshot, dispatch } = overlay
  const stock = productionOf(viewedFarm)
  const ready =
    stock.milkReadyAt > 0 && stock.milkReadyAt <= now && stock.milkReadyAt <= stock.fedUntil
  return (
    <>
      {(['cow', 'cat'] as const).map((animal) => (
        <div className="farm-row" key={animal}>
          <span className="farm-product-icon" aria-hidden>
            {animal === 'cow' ? '🐄' : '🐈'}
          </span>
          <div className="farm-row-main">
            <strong>{animal === 'cow' ? 'Dairy cow' : 'Farm cat'}</strong>
            <small>
              {animal === 'cow'
                ? 'Feed → milk every 15 minutes'
                : 'A friendly companion for your farm'}
            </small>
          </div>
          {own && !stock[animal] && (
            <button
              type="button"
              className="farm-button"
              disabled={
                snapshot.busy ||
                (viewedFarm?.level ?? 1) < ANIMALS[animal].level ||
                (viewedFarm?.coins ?? 0) < ANIMALS[animal].cost
              }
              onClick={() => dispatch({ type: 'adopt-animal', animal })}
            >
              Adopt · {ANIMALS[animal].cost}
            </button>
          )}
          {own && animal === 'cat' && stock.cat && (
            <button
              type="button"
              className="farm-button"
              disabled={
                snapshot.busy ||
                (stock.catPettedAt > 0 && now < stock.catPettedAt + PRODUCTION_LIMITS.petCooldownMs)
              }
              onClick={() => dispatch({ type: 'pet-cat' })}
            >
              Pet ♥
            </button>
          )}
        </div>
      ))}
      {stock.cow && (
        <div className="farm-row">
          <div className="farm-row-main">
            <strong>🥛 {stock.milk} milk</strong>
            <small>
              {ready
                ? 'Ready to collect'
                : stock.fedUntil > now
                  ? `Next milk: ${formatDurationShort(stock.milkReadyAt - now)}`
                  : 'Your cow is hungry'}
            </small>
          </div>
          {own && (
            <button
              type="button"
              className="farm-button"
              disabled={snapshot.busy || (!ready && stock.fedUntil > now)}
              onClick={() => dispatch({ type: ready ? 'collect-milk' : 'feed-cow' })}
            >
              {ready ? 'Collect' : `Feed · ${PRODUCTION_LIMITS.feedCost}`}
            </button>
          )}
        </div>
      )}
      {own && stock.milk > 0 && (
        <button
          type="button"
          className="farm-button secondary full"
          disabled={snapshot.busy}
          onClick={() => dispatch({ type: 'sell-product', productId: 'milk' })}
        >
          Sell milk · {stock.milk * PRODUCTION_LIMITS.milkPrice} coins
        </button>
      )}
      <p className="farm-muted">
        Animals unlock at level 2. Feed lasts one hour; production stops when feed runs out.
      </p>
    </>
  )
}

const FarmWorkshop = ({ overlay }: { overlay: FarmOverlayModel }) => {
  const { viewedFarm, own, now, snapshot, dispatch } = overlay
  const stock = productionOf(viewedFarm)
  const upgrade = WORKSHOPS[stock.workshop]
  return (
    <>
      <p className="farm-muted">Turn ingredients into products worth twice their raw sale value.</p>
      {own && upgrade && (
        <button
          type="button"
          className="farm-button full"
          disabled={
            snapshot.busy ||
            (viewedFarm?.level ?? 1) < upgrade.level ||
            (viewedFarm?.coins ?? 0) < upgrade.cost
          }
          onClick={() => dispatch({ type: 'upgrade-workshop' })}
        >
          {stock.workshop === 0 ? 'Build workshop' : 'Upgrade workshop'} · Lv.{upgrade.level} ·{' '}
          {upgrade.cost} coins
        </button>
      )}
      {stock.job && (
        <div className="farm-row">
          <div className="farm-row-main">
            <strong>{RECIPES[stock.job.recipeId].name}</strong>
            <small>
              {stock.job.readyAt <= now ? 'Ready' : formatDurationShort(stock.job.readyAt - now)}
            </small>
          </div>
          {own && (
            <button
              type="button"
              className="farm-button"
              disabled={snapshot.busy || stock.job.readyAt > now}
              onClick={() => dispatch({ type: 'collect-product' })}
            >
              Collect
            </button>
          )}
        </div>
      )}
      {(Object.keys(RECIPES) as ProductId[]).map((id) => {
        const recipe = RECIPES[id]
        const ingredients = [
          ...(recipe.milk ? [`${recipe.milk} milk`] : []),
          ...Object.entries(recipe.crops).map(
            ([crop, amount]) => `${amount} ${CROP_CATALOG[crop as CropId].name}`,
          ),
        ].join(' + ')
        const available =
          stock.milk >= recipe.milk &&
          Object.entries(recipe.crops).every(
            ([crop, amount]) => (viewedFarm?.barn[crop as CropId] ?? 0) >= amount,
          )
        return (
          <div className="farm-row" key={id}>
            <span className="farm-product-icon" aria-hidden>
              {recipe.icon}
            </span>
            <div className="farm-row-main">
              <strong>
                {recipe.name} · {stock.products[id]}
              </strong>
              <small>
                {ingredients} · {formatDurationShort(recipe.durationMs)} · Lv.{recipe.level}
              </small>
              <br />
              <small>Sell: {recipe.sellPrice} coins</small>
            </div>
            {own && (
              <div className="farm-production-actions">
                <button
                  type="button"
                  className="farm-button"
                  disabled={
                    snapshot.busy ||
                    Boolean(stock.job) ||
                    stock.workshop < recipe.workshop ||
                    (viewedFarm?.level ?? 1) < recipe.level ||
                    !available
                  }
                  onClick={() => dispatch({ type: 'start-processing', recipeId: id })}
                >
                  Make
                </button>
                <button
                  type="button"
                  className="farm-button secondary"
                  disabled={snapshot.busy || stock.products[id] === 0}
                  onClick={() => dispatch({ type: 'sell-product', productId: id })}
                >
                  Sell
                </button>
              </div>
            )}
          </div>
        )
      })}
    </>
  )
}

const FarmPond = ({ overlay }: { overlay: FarmOverlayModel }) => {
  const { viewedFarm, own, now, snapshot, dispatch } = overlay
  const stock = productionOf(viewedFarm)
  return (
    <>
      <p>🎣 Cast a line and discover the pond collection.</p>
      {own && (
        <button
          type="button"
          className="farm-button full"
          disabled={
            snapshot.busy ||
            stock.nextFishingAt > now ||
            (viewedFarm?.coins ?? 0) < PRODUCTION_LIMITS.baitCost
          }
          onClick={() => dispatch({ type: 'fish' })}
        >
          {stock.nextFishingAt > now
            ? `Resting · ${formatDurationShort(stock.nextFishingAt - now)}`
            : `Fish · ${PRODUCTION_LIMITS.baitCost} coins`}
        </button>
      )}
      <p className="farm-muted">
        One cast every five minutes. Fish are a collection activity; bait can cost more than the
        catch.
      </p>
      {(Object.keys(FISH) as FishId[]).map((id) => (
        <div className="farm-row" key={id}>
          <span className="farm-product-icon" aria-hidden>
            {FISH[id].icon}
          </span>
          <div className="farm-row-main">
            <strong>
              {stock.fishBook & { carp: 1, trout: 2, koi: 4 }[id] ? '✓ ' : ''}
              {FISH[id].name} · {stock.fish[id]}
            </strong>
            <small>
              Lv.{FISH[id].level} · {FISH[id].price} coins each
            </small>
          </div>
          {own && (
            <button
              type="button"
              className="farm-button secondary"
              disabled={snapshot.busy || stock.fish[id] === 0}
              onClick={() => dispatch({ type: 'sell-fish', fishId: id })}
            >
              Sell
            </button>
          )}
        </div>
      ))}
    </>
  )
}

const FarmDecorations = ({ overlay }: { overlay: FarmOverlayModel }) => {
  const { viewedFarm, own, snapshot, dispatch } = overlay
  const stock = productionOf(viewedFarm)
  return (
    <div className="farm-item-grid">
      {(Object.keys(DECORATIONS) as DecorationId[]).map((id) => (
        <div className="farm-item" key={id}>
          <span className="farm-product-icon" aria-hidden>
            {DECORATIONS[id].icon}
          </span>
          <strong>{DECORATIONS[id].name}</strong>
          <small>
            Lv.{DECORATIONS[id].level} · {DECORATIONS[id].cost} coins
          </small>
          {own && (
            <button
              type="button"
              className="farm-button"
              disabled={
                snapshot.busy ||
                stock.decorations.includes(id) ||
                (viewedFarm?.level ?? 1) < DECORATIONS[id].level ||
                (viewedFarm?.coins ?? 0) < DECORATIONS[id].cost
              }
              onClick={() => dispatch({ type: 'buy-decoration', decorationId: id })}
            >
              {stock.decorations.includes(id) ? 'Placed' : 'Add to garden'}
            </button>
          )}
        </div>
      ))}
    </div>
  )
}

const FarmProductionPanels = ({ overlay }: { overlay: FarmOverlayModel }) => {
  const { panel, close, snapshot } = overlay
  const summary = snapshot.entrySummary
  if (panel.name === 'entry-summary' && summary)
    return (
      <FarmModal title="While you were away" onClose={close}>
        <p>
          <strong>{summary.visitors}</strong> visits since you last left.
        </p>
        {summary.entries.length ? (
          <ul className="farm-entry-log">
            {summary.entries.map((entry) => (
              <li key={entry.id}>
                <strong>{entry.actorName}</strong>
                <span>{entry.message}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="farm-muted">Your farm has been peaceful. Time to grow something!</p>
        )}
        <p className="farm-muted">Recent activity: up to 20 entries from the last 7 days.</p>
        <button type="button" className="farm-button full" onClick={close}>
          Start farming
        </button>
      </FarmModal>
    )
  const panels = {
    pasture: { title: 'Pasture', View: FarmPasture },
    workshop: { title: 'Workshop', View: FarmWorkshop },
    pond: { title: 'Fishing pond', View: FarmPond },
    decorations: { title: 'Farm decorations', View: FarmDecorations },
  }
  if (!panel.name || !(panel.name in panels)) return null
  const { title, View } = panels[panel.name as keyof typeof panels]
  return (
    <FarmModal title={title} onClose={close}>
      <View overlay={overlay} />
    </FarmModal>
  )
}
export { FarmProductionPanels }
