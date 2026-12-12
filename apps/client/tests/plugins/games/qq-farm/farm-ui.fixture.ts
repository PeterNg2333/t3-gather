import { createElement, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { vi } from 'vitest'
import type { FarmPanel } from '@/plugins/games/qq-farm/channel.types.ts'
import type { FarmLocale } from '@/plugins/games/qq-farm/model/locale.helper.ts'
import type { FarmRoomState, WorkshopRecipeId } from '@/plugins/games/qq-farm/model/types.ts'
import { FarmLocaleContext } from '@/plugins/games/qq-farm/overlay/locale.context.ts'
import type { FarmOverlayModel } from '@/plugins/games/qq-farm/overlay/farm-overlay.hooks.ts'
import { ANIMAL_IDS } from '@/plugins/games/qq-farm/model/pasture.catalog.ts'
import { CROP_IDS } from '@/plugins/games/qq-farm/model/crops.catalog.ts'
import { FISH_IDS } from '@/plugins/games/qq-farm/model/pond.catalog.ts'
import { WORKSHOP_RECIPES } from '@/plugins/games/qq-farm/model/workshop.catalog.ts'
import { establishedRoom, act, stockOf } from './farm-overhaul.fixture.ts'
import { alice, bob, carol, BASE_TIME } from './farm.fixture.ts'
import { createEventBus } from '@/kernel/sdk.ts'
import type { FarmChannel } from '@/plugins/games/qq-farm/channel.types.ts'

const overlayFor = (
  room = establishedRoom(),
  options: {
    panel?: FarmPanel
    ownerId?: string
    actorId?: string
    now?: number
    locale?: FarmLocale
    busy?: boolean
  } = {},
): FarmOverlayModel => {
  const actorId = options.actorId ?? alice.uid
  const ownerId = options.ownerId ?? actorId
  const now = options.now ?? BASE_TIME
  return {
    channel: createEventBus<FarmChannel>(),
    snapshot: {
      locale: options.locale ?? 'en',
      roomState: room,
      farmSeats: Object.fromEntries(
        Object.values(room.players).map((farm) => [farm.uid, farm.seat]),
      ),
      findingFriend: false,
      ownerId,
      selectedTool: 'smart',
      selectedSeed: 'radish',
      busy: options.busy ?? false,
      statusMessage: '',
      statusTone: 'info',
      ready: true,
      fieldReady: true,
      entryReady: true,
      entrySummary: null,
    },
    panel: { name: options.panel ?? null },
    now,
    size: { width: 1280, height: 720 },
    notice: null,
    root: { current: null },
    myFarm: room.players[actorId],
    viewedFarm: room.players[ownerId],
    own: ownerId === actorId,
    selectedPlot: undefined,
    teammates: [alice, bob, carol],
    close: vi.fn(),
    open: vi.fn(),
    dispatch: vi.fn(),
    selectTool: vi.fn(),
    plant: vi.fn(),
    visit: vi.fn(),
    invite: vi.fn(),
  }
}
const renderFarm = (locale: FarmLocale, element: ReactElement) => {
  const html = renderToStaticMarkup(
    createElement(FarmLocaleContext.Provider, { value: locale }, element),
  )
  const text = html
    .replace(/<[^>]+>/g, ' ')
    .replaceAll('&#x27;', "'")
    .replaceAll('&amp;', '&')
  return { html, text }
}
const stockedRoom = (): FarmRoomState => {
  const room = establishedRoom()
  for (const farm of Object.values(room.players)) {
    for (const id of CROP_IDS) farm.barn[id] = 100
    const stock = stockOf(room, farm.uid)
    stock.fodder = 500
    stock.poop = 100
    stock.milk = 100
    for (const id of Object.keys(stock.byproducts) as (keyof typeof stock.byproducts)[])
      stock.byproducts[id] = 100
  }
  return room
}
const populatedRoom = (): FarmRoomState => {
  let room = stockedRoom()
  for (const enclosure of ['nest', 'pen'] as const)
    for (let tier = 1; tier < 3; tier++) room = act(room, { type: 'upgrade-enclosure', enclosure })
  for (const species of ANIMAL_IDS.slice(0, 12)) room = act(room, { type: 'buy-animal', species })
  room = act(room, { type: 'adopt-animal', animal: 'cat' })
  for (let slot = 0; slot < 6; slot++) room = act(room, { type: 'upgrade-workshop' })
  for (let tier = 1; tier < 3; tier++) room = act(room, { type: 'upgrade-pond' })
  for (const [slot, fishId] of FISH_IDS.slice(0, 6).entries())
    room = act(room, { type: 'plant-fry', slot, fishId })
  return room
}
const provisionRecipe = (room: FarmRoomState, id: WorkshopRecipeId): void => {
  const farm = room.players.alice
  const stock = stockOf(room)
  for (const item of WORKSHOP_RECIPES[id].ingredients) {
    if (item.kind === 'crop') farm.barn[item.id] = 100
    else if (item.kind === 'byproduct') {
      stock.byproducts[item.id] = 100
      if (item.id === 'milk') stock.milk = 100
    } else if (item.kind === 'fish') stock.fish[item.id] = 100
    else if (item.kind === 'product') stock.products[item.id] = 100
    else stock.poop = 100
  }
}
export { overlayFor, renderFarm, stockedRoom, populatedRoom, provisionRecipe }
