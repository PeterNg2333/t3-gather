import { createStore, type StoreApi } from 'zustand/vanilla'
import type { Dispose } from '@/shared/types.ts'
import type { FarmAssetKey } from '@/plugins/games/qq-farm/assets.manifest.ts'
import type { FarmRuntime } from '@/plugins/games/qq-farm/farm.sync.ts'
import type { WorldPoint } from '@/plugins/games/qq-farm/scene/production-layout.catalog.ts'
import type { CollectAction, HazardAction } from './pasture-effect.helper.ts'
import type { PastureSelection } from './pasture-selection.helper.ts'

const EFFECT_LIFETIME_MS = 1500

interface PastureEffect {
  key: number
  type: HazardAction | CollectAction['type']
  points: readonly (WorldPoint & { asset: FarmAssetKey; quantity?: number })[]
}

interface HazardSelection {
  type: HazardAction
  slot: number
  countBefore: number
  slotsBefore: readonly number[]
  clearedAt: number
}

interface PendingCollection {
  action: CollectAction
  origins: Map<string, WorldPoint>
  fallback: WorldPoint
}

interface PastureEffectStoreState {
  selected: PastureSelection | null
  effect: PastureEffect | null
  hazard: HazardSelection | null
}

interface PastureEffectController {
  store: StoreApi<PastureEffectStoreState>
  subscribe(listener: () => void): Dispose
  getState(): PastureEffectStoreState
  select(next: PastureSelection | null): void
  beginCollection(pending: PendingCollection): void
  showHazardEffect(hazard: HazardSelection, point: WorldPoint & { asset: FarmAssetKey }): void
  finish(key: number): void
}

const createEffectScheduler = (store: StoreApi<PastureEffectStoreState>) => {
  let cleanup: Dispose | null = null

  const clear = (): void => {
    cleanup?.()
    cleanup = null
  }

  const show = (next: PastureEffect): void => {
    clear()
    store.setState({ effect: next })
    const discard = (): void => {
      clear()
      store.setState((current) => (current.effect === next ? { effect: null } : current))
    }
    const timer = setTimeout(discard, EFFECT_LIFETIME_MS)
    const doc = typeof document === 'undefined' ? null : document
    doc?.addEventListener('visibilitychange', discard)
    cleanup = () => {
      clearTimeout(timer)
      doc?.removeEventListener('visibilitychange', discard)
    }
  }

  return { show, clear }
}

const clearSelectedIfRewarded = (
  store: StoreApi<PastureEffectStoreState>,
  rewardedIds: ReadonlySet<string>,
): void => {
  store.setState((current) => {
    if (current.selected?.kind !== 'animal' || !rewardedIds.has(current.selected.id)) {
      return current
    }
    return { selected: null }
  })
}

const createPastureEffectStore = (channel: FarmRuntime['channel']): PastureEffectController => {
  const store = createStore<PastureEffectStoreState>(() => ({
    selected: null,
    effect: null,
    hazard: null,
  }))
  const scheduler = createEffectScheduler(store)
  let sequence = 0
  let collection: PendingCollection | null = null
  let activeSubscribers = 0
  let stopChannel: Dispose | null = null

  const startChannel = (): Dispose =>
    channel.on('farm:feedback', ({ action, result }) => {
      const rewards = result.pastureRewards
      if (action.type !== 'steal-pasture' && rewards?.length) {
        clearSelectedIfRewarded(store, new Set(rewards.map((reward) => reward.animalId)))
      }
      const request = collection
      if (!request || request.action !== action) return
      collection = null
      const hidden = typeof document !== 'undefined' && document.hidden
      if (!rewards?.length || hidden) return
      scheduler.show({
        key: ++sequence,
        type: request.action.type,
        points: rewards.map(({ animalId, product, quantity }) => ({
          ...(request.origins.get(animalId) ?? request.fallback),
          asset: product === 'coin' ? 'coin' : `byproduct-${product}`,
          quantity,
        })),
      })
    })

  const subscribe = (listener: () => void): Dispose => {
    const unlisten = store.subscribe(listener)
    activeSubscribers += 1
    if (activeSubscribers === 1) stopChannel = startChannel()
    return () => {
      unlisten()
      activeSubscribers -= 1
      if (activeSubscribers > 0) return
      stopChannel?.()
      stopChannel = null
      scheduler.clear()
      collection = null
    }
  }

  return {
    store,
    subscribe,
    getState: store.getState,
    select: (next) => store.setState({ selected: next }),
    beginCollection: (pending) => {
      collection = pending
    },
    showHazardEffect: (hazard, point) => {
      store.setState({ hazard })
      scheduler.show({ key: ++sequence, type: hazard.type, points: [point] })
    },
    finish: (key) => {
      if (store.getState().effect?.key !== key) return
      scheduler.clear()
      store.setState({ effect: null })
    },
  }
}

export { createPastureEffectStore }
export type {
  HazardSelection,
  PastureEffect,
  PastureEffectController,
  PastureEffectStoreState,
  PendingCollection,
}
